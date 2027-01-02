// WE-M1.6-A-R1 (C04): the complete-envelope recorder.
//
// The transport lane already measures two levels: the raw canonical UTF-8 bytes of a document, and the serialized
// interop arguments and response records each side encodes for itself. Neither of those is the whole message. A Blazor
// interop message also carries its own framing - the invocation identity, the handler name and the argument list the
// protocol wraps around the payload - and only the party that wrote the frame knows its real size.
//
// This file measures that third level by recording the frames themselves. It is a classic (non-module) script
// referenced from the development-only /engine-interop page, which the host renders before the fingerprinted
// blazor.web.js at the end of <body>, so it is installed before the Blazor runtime opens its connection and can
// therefore observe every frame that connection sends and receives. It changes nothing about the frames: it counts
// them and passes them through.
//
// It is excluded from a default publication with the rest of wwwroot/js/engine-interop/, so no production page can
// load it.
(function () {
    const key = '__weWireRecorder';
    if (window[key]) {
        // The page may re-render this markup; a second copy must not double-count.
        return;
    }

    const encoder = typeof TextEncoder === 'function' ? new TextEncoder() : null;

    function byteLengthOf(data) {
        if (typeof data === 'string') {
            // A text frame carries UTF-8 bytes, not UTF-16 code units: an escaping-heavy document is measured wrong
            // if this is the character count.
            return encoder === null ? data.length : encoder.encode(data).length;
        }
        if (typeof ArrayBuffer !== 'undefined' && data instanceof ArrayBuffer) {
            return data.byteLength;
        }
        if (data && typeof data.byteLength === 'number') {
            return data.byteLength;
        }
        return 0;
    }

    const store = {
        // One entry per frame: which side of the browser it crossed, its real byte length, and the response allowance
        // the harness says was in force when it crossed. The allowance is stamped by the harness at each transfer
        // begin, which is what lets one case report its maxima separately per allowance rather than averaged.
        frames: [],
        allowance: 0,
        transports: [],
        setAllowance: function (bytes) {
            store.allowance = Number(bytes) > 0 ? Number(bytes) : 0;
        },
    };
    window[key] = store;

    function note(side, bytes) {
        store.frames.push({ side: side, bytes: bytes, allowance: store.allowance });
    }

    if (typeof WebSocket === 'function') {
        store.transports.push('websocket');

        // Outgoing frames: every message the browser puts on the wire, including the response to a host call.
        const nativeSend = WebSocket.prototype.send;
        WebSocket.prototype.send = function (data) {
            note('sent', byteLengthOf(data));
            return nativeSend.call(this, data);
        };

        // Incoming frames: every message the browser receives, including the host's chunk arguments. The recorder is
        // registered as an additional listener rather than wrapping the application's handler, so the transport's own
        // message handling is left exactly as it was.
        const nativeAdd = EventTarget.prototype.addEventListener;
        const counted = typeof WeakSet === 'function' ? new WeakSet() : null;
        const sockets = counted === null ? [] : counted;

        function countSocket(socket) {
            if (counted === null) {
                if (sockets.indexOf(socket) === -1) {
                    sockets.push(socket);
                    return true;
                }
                return false;
            }
            if (sockets.has(socket)) {
                return false;
            }
            sockets.add(socket);
            return true;
        }

        function listenOnce(socket) {
            if (countSocket(socket) !== true) {
                return;
            }
            nativeAdd.call(socket, 'message', function (event) {
                note('received', byteLengthOf(event.data));
            });
        }

        const nativeAddEventListener = WebSocket.prototype.addEventListener;
        WebSocket.prototype.addEventListener = function (type, handler, options) {
            if (type === 'message') {
                listenOnce(this);
            }
            return nativeAddEventListener.call(this, type, handler, options);
        };

        const onMessageDescriptor = Object.getOwnPropertyDescriptor(WebSocket.prototype, 'onmessage');
        if (onMessageDescriptor && typeof onMessageDescriptor.set === 'function') {
            // The transport may assign a handler instead of registering one; either way the socket gets counted.
            Object.defineProperty(WebSocket.prototype, 'onmessage', {
                get: onMessageDescriptor.get,
                set: function (handler) {
                    if (typeof handler === 'function') {
                        listenOnce(this);
                    }
                    onMessageDescriptor.set.call(this, handler);
                },
                enumerable: onMessageDescriptor.enumerable,
                configurable: true,
            });
        }
    }

    if (typeof WebTransport === 'function') {
        // Recorded only as availability, not as the transport in use: frames over WebTransport are not measured here.
        // A run whose WebSocket figures are non-zero is a run whose traffic really did cross a WebSocket, because that
        // is the only path this recorder can observe; a run over WebTransport would report zero frames rather than
        // pretending to have measured one.
        store.transports.push('webtransport-available');
    }
}());
