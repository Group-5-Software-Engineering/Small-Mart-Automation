
document.addEventListener("DOMContentLoaded", () => {

    // Confirm membership status changes

    const statusForms = document.querySelectorAll(
        "[data-status-form]"
    );

    statusForms.forEach(form => {

        form.addEventListener("submit", event => {

            const button = form.querySelector(
                "button[data-confirm]"
            );

            if (!button) {
                return;
            }

            const message = button.dataset.confirm;

            const confirmed = window.confirm(message);

            if (!confirmed) {

                event.preventDefault();

            }

        });

    });


    // Validate phone number format before submission

    const phoneInput = document.getElementById("phone");

    if (phoneInput) {

        function validatePhone() {

            const digits = phoneInput.value.replace(/\D/g, "");

            if (
                !/^[+\d\s().-]+$/.test(phoneInput.value) ||
                !/^\d{10,15}$/.test(digits)
            ) {

                phoneInput.setCustomValidity(
                    "Please enter a valid phone number."
                );

            } else {

                phoneInput.setCustomValidity("");

            }

        }

        phoneInput.addEventListener("input", validatePhone);

        phoneInput.addEventListener("blur", validatePhone);

        if (phoneInput.value) {

            validatePhone();

        }

    }

});
