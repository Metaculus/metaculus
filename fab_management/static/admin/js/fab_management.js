// Buttons are disabled only after the browser has read the clicked button's value
let fabFormSubmitted = false;
document.getElementById("fab-form").addEventListener("submit", (event) => {
    if (fabFormSubmitted) {
        event.preventDefault();
        return;
    }
    fabFormSubmitted = true;
    setTimeout(() => {
        event.target.querySelectorAll("button").forEach((button) => { button.disabled = true; });
    });
});
