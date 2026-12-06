document.addEventListener(
    "DOMContentLoaded",
    function () {

        const buttons = document.querySelectorAll(
            "[data-print-report]"
        );

        buttons.forEach(button => {

            button.addEventListener(
                "click",
                function () {
                    window.print();
                }
            );

        });

    }
);
