// In-app replacements for window.prompt / window.alert, built on the native <dialog> element.
// Only one dialog is open at a time; opening another cancels the previous one.

let activeDialog = null;

export function closeActiveDialog() {

    activeDialog?.close();
}

function createDialog(title) {

    const dialog = document.createElement("dialog");
    dialog.className = "we-dialog";
    dialog.setAttribute("aria-labelledby", "we-dialog-title");

    const form = document.createElement("form");
    form.method = "dialog";
    form.className = "we-dialog-form";

    const heading = document.createElement("h2");
    heading.id = "we-dialog-title";
    heading.className = "we-dialog-title";
    heading.textContent = title;

    form.appendChild(heading);
    dialog.appendChild(form);

    return { dialog, form };
}

function createButton(label, type, className) {

    const button = document.createElement("button");
    button.type = type;
    button.className = className;
    button.textContent = label;
    return button;
}

function open(dialog, onClosed) {

    activeDialog?.close();

    let closed = false;
    const handle = {
        close(result) {
            if (closed) {
                return;
            }

            closed = true;

            if (activeDialog === handle) {
                activeDialog = null;
            }

            if (dialog.open) {
                dialog.close();
            }

            dialog.remove();
            onClosed(result);
        }
    };

    activeDialog = handle;

    // Esc fires "cancel" before the dialog closes itself; route it through the same cleanup path.
    dialog.addEventListener("cancel", event => {
        event.preventDefault();
        handle.close(null);
    });

    document.body.appendChild(dialog);

    if (typeof dialog.showModal === "function") {
        dialog.showModal();
    } else {
        dialog.setAttribute("open", "");
    }

    return handle;
}

/**
 * Asks for a single line of text.
 * Resolves to the entered string (not trimmed), or null when cancelled.
 * `validate(value)` returns an error message to keep the dialog open, or a falsy value to accept.
 */
export function promptDialog({ title, label = "", value = "", placeholder = "", confirmText = "OK", validate = null }) {

    return new Promise(resolve => {
        const { dialog, form } = createDialog(title);

        const field = document.createElement("label");
        field.className = "we-dialog-field";
        field.textContent = label;

        const input = document.createElement("input");
        input.type = "text";
        input.className = "we-dialog-input";
        input.value = value;
        input.placeholder = placeholder;
        input.autocomplete = "off";
        input.spellcheck = false;
        field.appendChild(input);

        const error = document.createElement("p");
        error.className = "we-dialog-error";
        error.setAttribute("role", "alert");
        error.hidden = true;

        const actions = document.createElement("div");
        actions.className = "we-dialog-actions";

        const cancel = createButton("Cancel", "button", "we-dialog-button");
        const confirm = createButton(confirmText, "submit", "we-dialog-button we-dialog-button-primary");
        actions.append(cancel, confirm);

        form.append(field, error, actions);

        const handle = open(dialog, resolve);

        cancel.addEventListener("click", () => handle.close(null));

        form.addEventListener("submit", event => {
            event.preventDefault();

            const message = validate ? validate(input.value) : null;

            if (message) {
                error.textContent = message;
                error.hidden = false;
                input.focus();
                return;
            }

            handle.close(input.value);
        });

        input.addEventListener("input", () => { error.hidden = true; });

        input.focus();
        input.select();
    });
}

/** Shows a message with a single OK button. Resolves when dismissed. */
export function alertDialog(message, title = "Notice") {

    return new Promise(resolve => {
        const { dialog, form } = createDialog(title);

        const body = document.createElement("p");
        body.className = "we-dialog-message";
        body.textContent = message;

        const actions = document.createElement("div");
        actions.className = "we-dialog-actions";

        const ok = createButton("OK", "submit", "we-dialog-button we-dialog-button-primary");
        actions.appendChild(ok);

        form.append(body, actions);

        const handle = open(dialog, () => resolve());

        form.addEventListener("submit", event => {
            event.preventDefault();
            handle.close(true);
        });

        ok.focus();
    });
}
