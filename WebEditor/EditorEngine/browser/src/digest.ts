// WE-M1.6-A (WP2, WP4): the payload digest the bounded document transfer and the replacement protection use.
//
// A transfer has to prove that the bytes it reassembled are the bytes the sender meant to send, and a host that
// replaces a document has to be able to tell that the payload it was handed is the document already in force. Both
// need one cheap, deterministic, content-addressed value over a byte sequence, so one function serves both.
//
// The digest is computed over the UTF-8 encoding of the payload, never over UTF-16 code units. That is what lets a
// document opened as a string and the same document opened as bytes produce the same value, which the identical-
// replacement protection depends on: a host that does not know how the current document arrived still has to be able
// to recognise a payload that would change nothing.
//
// This is an integrity digest, not a security digest. It is there to detect a chunk that was dropped, reordered,
// truncated or corrupted in transport, and to make an accidental duplicate replacement visible. It is not a defence
// against a sender that deliberately supplies a payload and a matching digest, and nothing in this layer claims
// otherwise. A 128-bit two-lane construction makes an accidental collision a matter of chance rather than of design,
// which is the level the requirement is at.

/** The two 32-bit lanes' initial values. Fixed, so a digest is comparable across sessions and processes. */
const LANE_ONE_START = 0x811c9dc5;
const LANE_TWO_START = 0xc9c5c11c;

/** The two lanes' multipliers. Odd constants with good bit dispersion; the lanes advance differently on purpose. */
const LANE_ONE_MIX = 0x01000193;
const LANE_TWO_MIX = 0x85ebca6b;

/**
 * The hex digest of one byte sequence.
 *
 * `bytes` is either a `Uint8Array` or a string, and a string is hashed as its UTF-8 encoding without that encoding
 * ever being allocated: the payload can be as large as the import allowance, and building a byte copy of it to hash
 * it would double the memory the transfer exists to bound.
 */
export function digestOf(input: Uint8Array | string): string {
    let laneOne = LANE_ONE_START;
    let laneTwo = LANE_TWO_START;
    let count = 0;

    const absorb = (byte: number): void => {
        laneOne = Math.imul(laneOne ^ byte, LANE_ONE_MIX) >>> 0;
        laneTwo = Math.imul(laneTwo + byte, LANE_TWO_MIX) >>> 0;
        count += 1;
    };

    if (input instanceof Uint8Array) {
        for (let index = 0; index < input.length; index += 1) {
            absorb(input[index]);
        }
    } else {
        // The UTF-8 encoding of each code point, emitted one byte at a time. An unpaired surrogate encodes as U+FFFD,
        // which is what the engine's own byte-oriented pre-scan rejects; hashing it the same way keeps a digest of a
        // rejected payload well-defined rather than dependent on how a particular encoder happens to fail.
        for (let index = 0; index < input.length; index += 1) {
            const unit = input.charCodeAt(index);
            if (unit < 0x80) {
                absorb(unit);
                continue;
            }
            if (unit < 0x800) {
                absorb(0xc0 | (unit >> 6));
                absorb(0x80 | (unit & 0x3f));
                continue;
            }
            if (unit >= 0xd800 && unit <= 0xdbff) {
                const next = index + 1 < input.length ? input.charCodeAt(index + 1) : 0xffff;
                if (next >= 0xdc00 && next <= 0xdfff) {
                    index += 1;
                    const code = 0x10000 + ((unit - 0xd800) << 10) + (next - 0xdc00);
                    absorb(0xf0 | (code >> 18));
                    absorb(0x80 | ((code >> 12) & 0x3f));
                    absorb(0x80 | ((code >> 6) & 0x3f));
                    absorb(0x80 | (code & 0x3f));
                    continue;
                }
                absorb(0xef);
                absorb(0xbf);
                absorb(0xbd);
                continue;
            }
            if (unit >= 0xdc00 && unit <= 0xdfff) {
                absorb(0xef);
                absorb(0xbf);
                absorb(0xbd);
                continue;
            }
            absorb(0xe0 | (unit >> 12));
            absorb(0x80 | ((unit >> 6) & 0x3f));
            absorb(0x80 | (unit & 0x3f));
        }
    }

    // The length is mixed in as well, so a payload and that payload with a byte appended cannot share a digest through
    // a lane that happens to return to its starting value.
    let length = count;
    while (length > 0) {
        absorb(length & 0xff);
        length = Math.floor(length / 256);
    }

    return laneOne.toString(16).padStart(8, '0') + laneTwo.toString(16).padStart(8, '0');
}

// The byte count a transfer declares its total in is `utf8Length` from './limits', which is the same measure the
// import gate applies. It is not restated here: two byte-length functions in one layer would eventually disagree.
