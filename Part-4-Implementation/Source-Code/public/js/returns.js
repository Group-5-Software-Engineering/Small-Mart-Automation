
document.addEventListener("DOMContentLoaded", () => {

    const form = document.getElementById("returnForm");

    if (!form) {
        return;
    }


    // ==========================================
    // DOM ELEMENTS
    // ==========================================

    const cards = form.querySelectorAll(
        "[data-return-item]"
    );

    const selectedItems = document.getElementById(
        "selectedItems"
    );

    const grossRefundSubtotal = document.getElementById(
        "grossRefundSubtotal"
    );

    const refundDiscount = document.getElementById(
        "refundDiscount"
    );

    const refundSubtotal = document.getElementById(
        "refundSubtotal"
    );

    const refundTax = document.getElementById(
        "refundTax"
    );

    const refundTotal = document.getElementById(
        "refundTotal"
    );

    const processButton = document.getElementById(
        "processReturnButton"
    );

    const validationMessage = document.getElementById(
        "returnValidationMessage"
    );


    // ==========================================
    // LOYALTY DOM ELEMENTS
    // ==========================================

    const loyaltyBalanceBefore = document.getElementById(
        "loyaltyBalanceBefore"
    );

    const loyaltyPointsReversed = document.getElementById(
        "loyaltyPointsReversed"
    );

    const loyaltyPointsRestored = document.getElementById(
        "loyaltyPointsRestored"
    );

    const loyaltyNetAdjustment = document.getElementById(
        "loyaltyNetAdjustment"
    );

    const loyaltyBalanceAfter = document.getElementById(
        "loyaltyBalanceAfter"
    );

    const negativeBalanceWarning = document.getElementById(
        "loyaltyNegativeBalanceWarning"
    );


    // ==========================================
    // ORIGINAL SALE LOYALTY INFORMATION
    // ==========================================

    const isMember =
        form.dataset.isMember === "true";

    const currentBalance =
        Number(form.dataset.currentBalance);

    const originalEarned =
        Number(form.dataset.originalEarned);

    const originalRedeemed =
        Number(form.dataset.originalRedeemed);

    const originalEligibleCents =
        Number(form.dataset.originalEligibleCents);

    const originalDiscountCents =
        Number(form.dataset.originalDiscountCents);

    const previousRefundCents =
        Number(form.dataset.previousRefundCents);

    const previousDiscountCents =
        Number(form.dataset.previousDiscountCents);

    const previousReversed =
        Number(form.dataset.previousReversed);

    const previousRestored =
        Number(form.dataset.previousRestored);

    const pointsPerDollar =
        Number(form.dataset.pointsPerDollar);


    let submitting = false;


    // ==========================================
    // FORMAT MONEY
    // ==========================================

    function formatMoney(cents) {

        return "$" + (cents / 100).toFixed(2);

    }


    // ==========================================
    // FORMAT POINTS
    // ==========================================

    function formatPoints(points) {

        return points.toLocaleString("en-CA") + " pts";

    }


    function formatSignedPoints(points) {

        if (points > 0) {

            return "+" + formatPoints(points);

        }

        return formatPoints(points);

    }


    function formatDiscount(cents) {

        return cents > 0

            ? "-" + formatMoney(cents)

            : formatMoney(0);

    }


    // ==========================================
    // UPDATE TEXT SAFELY
    // ==========================================

    function setText(element, value) {

        if (element) {

            element.textContent = value;

        }

    }


    // ==========================================
    // VALIDATE NON-NEGATIVE INTEGER
    // ==========================================

    function isNonNegativeInteger(value) {

        return Number.isSafeInteger(value) &&
            value >= 0;

    }


    // ==========================================
    // CUMULATIVE PROPORTIONAL ROUNDING
    // ==========================================

    function proportionalRound(total, part, whole) {

        if (

            !isNonNegativeInteger(total) ||

            !isNonNegativeInteger(part) ||

            !Number.isSafeInteger(whole) ||

            whole <= 0 ||

            part > whole

        ) {

            throw new Error(
                "Invalid historical refund information."
            );

        }

        const numerator =
            BigInt(total) * BigInt(part);

        const denominator =
            BigInt(whole);

        // Exact positive half-up rounding.

        return Number(

            (2n * numerator + denominator) /
            (2n * denominator)

        );

    }


    // ==========================================
    // CUMULATIVE PROPORTIONAL FLOOR
    // ==========================================

    function proportionalFloor(total, part, whole) {

        if (

            !isNonNegativeInteger(total) ||

            !isNonNegativeInteger(part) ||

            !Number.isSafeInteger(whole) ||

            whole <= 0 ||

            part > whole

        ) {

            throw new Error(
                "Invalid historical loyalty information."
            );

        }

        return Number(

            BigInt(total) *
            BigInt(part) /
            BigInt(whole)

        );

    }


    // ==========================================
    // CALCULATE INDIVIDUAL ITEM REFUND
    // ==========================================

    function calculateItemRefund(card, quantity) {

        const purchased = Number(
            card.dataset.purchased
        );

        const returned = Number(
            card.dataset.returned
        );

        const unitPriceCents = Number(
            card.dataset.unitPriceCents
        );

        const originalTaxCents = Number(
            card.dataset.taxCents
        );

        const itemDiscountCents = Number(
            card.dataset.discountCents
        );


        // Validate original purchase information.

        if (

            !Number.isSafeInteger(purchased) ||

            purchased <= 0 ||

            !isNonNegativeInteger(returned) ||

            returned > purchased ||

            !isNonNegativeInteger(unitPriceCents) ||

            !isNonNegativeInteger(originalTaxCents) ||

            !isNonNegativeInteger(itemDiscountCents)

        ) {

            throw new Error(
                "Invalid original product information."
            );

        }


        // Validate requested quantity.

        if (

            !Number.isSafeInteger(quantity) ||

            quantity < 1 ||

            quantity > purchased - returned

        ) {

            throw new Error(
                "Please enter a valid return quantity."
            );

        }


        const originalGrossCents =
            unitPriceCents * purchased;

        const grossCents =
            unitPriceCents * quantity;

        if (

            !Number.isSafeInteger(originalGrossCents) ||

            !Number.isSafeInteger(grossCents) ||

            itemDiscountCents > originalGrossCents

        ) {

            throw new Error(
                "Invalid original product amount."
            );

        }


        // ======================================
        // CALCULATE ORIGINAL DISCOUNT PORTION
        // ======================================

        const previousDiscount = proportionalRound(

            itemDiscountCents,

            returned,

            purchased

        );

        const cumulativeDiscount = proportionalRound(

            itemDiscountCents,

            returned + quantity,

            purchased

        );

        const discountCents =
            cumulativeDiscount - previousDiscount;


        // ======================================
        // CALCULATE NET REFUND SUBTOTAL
        // ======================================

        const subtotalCents =
            grossCents - discountCents;


        // ======================================
        // CALCULATE HISTORICAL TAX PORTION
        // ======================================

        const previousTax = proportionalRound(

            originalTaxCents,

            returned,

            purchased

        );

        const cumulativeTax = proportionalRound(

            originalTaxCents,

            returned + quantity,

            purchased

        );

        const taxCents =
            cumulativeTax - previousTax;


        // ======================================
        // CALCULATE FINAL ITEM REFUND
        // ======================================

        const totalCents =
            subtotalCents + taxCents;

        if (

            !isNonNegativeInteger(discountCents) ||

            !isNonNegativeInteger(subtotalCents) ||

            !isNonNegativeInteger(taxCents) ||

            !isNonNegativeInteger(totalCents)

        ) {

            throw new Error(
                "Invalid calculated refund amount."
            );

        }

        return {

            grossCents,

            discountCents,

            subtotalCents,

            taxCents,

            totalCents

        };

    }


    // ==========================================
    // CALCULATE LOYALTY RETURN PREVIEW
    // ==========================================

    function calculateLoyaltyPreview(
        subtotalCents,
        discountCents
    ) {

        if (!isMember) {

            if (discountCents !== 0) {

                throw new Error(
                    "Guest purchases cannot have loyalty discounts."
                );

            }

            return {

                balanceBefore: 0,

                reversed: 0,

                restored: 0,

                netAdjustment: 0,

                balanceAfter: 0

            };

        }


        // ======================================
        // VALIDATE HISTORICAL LOYALTY DATA
        // ======================================

        const values = [

            originalEarned,

            originalRedeemed,

            originalEligibleCents,

            originalDiscountCents,

            previousRefundCents,

            previousDiscountCents,

            previousReversed,

            previousRestored,

            subtotalCents,

            discountCents

        ];

        if (

            !values.every(isNonNegativeInteger) ||

            !Number.isSafeInteger(currentBalance) ||

            !Number.isSafeInteger(pointsPerDollar) ||

            pointsPerDollar <= 0 ||

            previousReversed > originalEarned ||

            previousRestored > originalRedeemed ||

            previousRefundCents > originalEligibleCents ||

            previousDiscountCents > originalDiscountCents

        ) {

            throw new Error(
                "Historical loyalty information is invalid."
            );

        }


        // ======================================
        // CALCULATE CUMULATIVE RETURN AMOUNTS
        // ======================================

        const cumulativeRefundCents =

            previousRefundCents +
            subtotalCents;

        const cumulativeDiscountCents =

            previousDiscountCents +
            discountCents;

        if (

            !Number.isSafeInteger(cumulativeRefundCents) ||

            !Number.isSafeInteger(cumulativeDiscountCents) ||

            cumulativeRefundCents > originalEligibleCents ||

            cumulativeDiscountCents > originalDiscountCents

        ) {

            throw new Error(
                "The return exceeds the original purchase amount."
            );

        }


        // ======================================
        // CALCULATE EARNED POINTS REVERSAL
        // ======================================

        const remainingEligibleCents =

            originalEligibleCents -
            cumulativeRefundCents;

        const remainingEarnedPoints = Number(

            BigInt(remainingEligibleCents) *
            BigInt(pointsPerDollar) /
            100n

        );

        const cumulativeReversed =

            originalEarned -
            Math.min(
                originalEarned,
                remainingEarnedPoints
            );

        const reversed =

            cumulativeReversed -
            previousReversed;


        // ======================================
        // CALCULATE REDEEMED POINTS RESTORATION
        // ======================================

        let cumulativeRestored = 0;

        if (originalRedeemed > 0) {

            if (originalDiscountCents <= 0) {

                throw new Error(
                    "Original redemption discount is invalid."
                );

            }

            cumulativeRestored = proportionalFloor(

                originalRedeemed,

                cumulativeDiscountCents,

                originalDiscountCents

            );

        }

        const restored =

            cumulativeRestored -
            previousRestored;


        // ======================================
        // VALIDATE LOYALTY ADJUSTMENTS
        // ======================================

        if (

            !isNonNegativeInteger(reversed) ||

            !isNonNegativeInteger(restored) ||

            reversed >
                originalEarned - previousReversed ||

            restored >
                originalRedeemed - previousRestored

        ) {

            throw new Error(
                "Previous loyalty adjustments are inconsistent."
            );

        }


        // ======================================
        // CALCULATE ESTIMATED CUSTOMER BALANCE
        // ======================================

        const netAdjustment =
            restored - reversed;

        const balanceAfter =
            currentBalance + netAdjustment;

        if (!Number.isSafeInteger(balanceAfter)) {

            throw new Error(
                "Calculated loyalty balance is invalid."
            );

        }

        return {

            balanceBefore: currentBalance,

            reversed,

            restored,

            netAdjustment,

            balanceAfter

        };

    }


    // ==========================================
    // UPDATE POINT COLOURS
    // ==========================================

    function updatePointColour(element, points) {

        if (!element) {
            return;
        }

        element.classList.toggle(

            "return-negative-points",

            points < 0

        );

        element.classList.toggle(

            "return-positive-points",

            points > 0

        );

    }


    // ==========================================
    // UPDATE LOYALTY DISPLAY
    // ==========================================

    function updateLoyaltyDisplay(preview) {

        if (!isMember) {
            return;
        }

        setText(

            loyaltyBalanceBefore,

            formatPoints(preview.balanceBefore)

        );

        setText(

            loyaltyPointsReversed,

            formatSignedPoints(-preview.reversed)

        );

        setText(

            loyaltyPointsRestored,

            formatSignedPoints(preview.restored)

        );

        setText(

            loyaltyNetAdjustment,

            formatSignedPoints(preview.netAdjustment)

        );

        setText(

            loyaltyBalanceAfter,

            formatPoints(preview.balanceAfter)

        );

        updatePointColour(

            loyaltyBalanceBefore,

            preview.balanceBefore

        );

        updatePointColour(

            loyaltyNetAdjustment,

            preview.netAdjustment

        );

        updatePointColour(

            loyaltyBalanceAfter,

            preview.balanceAfter

        );

        if (negativeBalanceWarning) {

            negativeBalanceWarning.hidden =
                preview.balanceAfter >= 0;

        }

    }


    // ==========================================
    // RESET LOYALTY DISPLAY
    // ==========================================

    function resetLoyaltyDisplay() {

        if (!isMember) {
            return;
        }

        if (!Number.isSafeInteger(currentBalance)) {

            setText(loyaltyBalanceBefore, "Unavailable");

            setText(loyaltyBalanceAfter, "Unavailable");

            setText(loyaltyPointsReversed, "0 pts");

            setText(loyaltyPointsRestored, "0 pts");

            setText(loyaltyNetAdjustment, "0 pts");

            return;

        }

        updateLoyaltyDisplay({

            balanceBefore: currentBalance,

            reversed: 0,

            restored: 0,

            netAdjustment: 0,

            balanceAfter: currentBalance

        });

    }


    // ==========================================
    // UPDATE INDIVIDUAL PRODUCT DISPLAY
    // ==========================================

    function updateItemDisplay(card, amounts) {

        setText(

            card.querySelector(".item-gross-value"),

            formatMoney(amounts.grossCents)

        );

        setText(

            card.querySelector(".item-discount-value"),

            formatDiscount(amounts.discountCents)

        );

        setText(

            card.querySelector(".item-subtotal-value"),

            formatMoney(amounts.subtotalCents)

        );

        setText(

            card.querySelector(".item-tax-value"),

            formatMoney(amounts.taxCents)

        );

        setText(

            card.querySelector(".item-refund-value"),

            formatMoney(amounts.totalCents)

        );

    }


    // ==========================================
    // RESET INDIVIDUAL PRODUCT DISPLAY
    // ==========================================

    function resetItemDisplay(card) {

        updateItemDisplay(card, {

            grossCents: 0,

            discountCents: 0,

            subtotalCents: 0,

            taxCents: 0,

            totalCents: 0

        });

    }


    // ==========================================
    // UPDATE PRODUCT CONDITION MESSAGE
    // ==========================================

    function updateConditionMessage(
        condition,
        message
    ) {

        if (!message) {
            return;
        }

        if (condition === "sellable") {

            message.textContent =

                "Sellable items may be restored " +
                "after inventory and batch verification.";

            message.classList.remove(
                "condition-warning"
            );

        } else if (condition === "damaged") {

            message.textContent =

                "Damaged products will not be " +
                "restored to sellable inventory.";

            message.classList.add(
                "condition-warning"
            );

        } else if (condition === "expired") {

            message.textContent =

                "Expired products will not be " +
                "restored to sellable inventory.";

            message.classList.add(
                "condition-warning"
            );

        }

    }


    // ==========================================
    // SHOW VALIDATION MESSAGE
    // ==========================================

    function showValidationMessage(message) {

        if (!validationMessage) {
            return;
        }

        validationMessage.textContent =
            message || "";

        validationMessage.hidden =
            !message;

    }


    // ==========================================
    // CALCULATE COMPLETE REFUND SUMMARY
    // ==========================================

    function updateRefund() {

        let totalItems = 0;

        let grossCents = 0;

        let discountCents = 0;

        let subtotalCents = 0;

        let taxCents = 0;

        let valid = true;

        let calculationValid = true;

        let firstError = "";

        let selectedCount = 0;


        function invalidate(message) {

            valid = false;

            if (!firstError) {

                firstError = message;

            }

        }


        // ======================================
        // PROCESS EACH PRODUCT CARD
        // ======================================

        cards.forEach(card => {

            const checkbox = card.querySelector(
                ".item-select"
            );

            const fields = card.querySelector(
                ".return-item-fields"
            );

            if (!checkbox || !fields) {
                return;
            }

            const quantityInput = card.querySelector(
                ".return-quantity"
            );

            const condition = card.querySelector(
                ".return-condition"
            );

            const reason = card.querySelector(
                ".return-reason"
            );

            const message = card.querySelector(
                ".condition-message"
            );

            const selected =

                checkbox.checked &&
                !checkbox.disabled;


            // ==================================
            // ENABLE OR DISABLE PRODUCT FIELDS
            // ==================================

            fields.hidden = !selected;

            quantityInput.disabled = !selected;

            condition.disabled = !selected;

            reason.disabled = !selected;

            quantityInput.required = selected;

            condition.required = selected;

            reason.required = selected;

            card.classList.toggle(

                "return-item-selected",

                selected

            );

            if (!selected) {

                resetItemDisplay(card);

                return;

            }

            selectedCount++;


            // ==================================
            // VALIDATE AND CALCULATE ITEM REFUND
            // ==================================

            const quantity = Number(
                quantityInput.value
            );

            try {

                const amounts = calculateItemRefund(

                    card,

                    quantity

                );

                totalItems += quantity;

                grossCents += amounts.grossCents;

                discountCents += amounts.discountCents;

                subtotalCents += amounts.subtotalCents;

                taxCents += amounts.taxCents;

                updateItemDisplay(card, amounts);

            } catch (error) {

                invalidate(error.message);

                calculationValid = false;

                resetItemDisplay(card);

            }


            // ==================================
            // VALIDATE RETURN CONDITION
            // ==================================

            if (

                !["sellable", "damaged", "expired"]
                    .includes(condition.value)

            ) {

                invalidate(
                    "Please select a valid product condition."
                );

            }


            // ==================================
            // VALIDATE RETURN REASON
            // ==================================

            const returnReason =
                reason.value.trim();

            if (!returnReason) {

                invalidate(
                    "Please enter a reason for every selected product."
                );

            } else if (returnReason.length > 500) {

                invalidate(
                    "Return reasons cannot exceed 500 characters."
                );

            }


            // ==================================
            // UPDATE CONDITION INFORMATION
            // ==================================

            updateConditionMessage(

                condition.value,

                message

            );

        });


        // ======================================
        // VALIDATE COMPLETE REFUND AMOUNTS
        // ======================================

        const totalCents =
            subtotalCents + taxCents;

        const totals = [

            totalItems,

            grossCents,

            discountCents,

            subtotalCents,

            taxCents,

            totalCents

        ];

        if (

            !totals.every(isNonNegativeInteger) ||

            grossCents - discountCents !== subtotalCents

        ) {

            invalidate(
                "The calculated refund amount is invalid."
            );

            calculationValid = false;

        }


        // ======================================
        // UPDATE REFUND SUMMARY
        // ======================================

        setText(selectedItems, totalItems);

        setText(

            grossRefundSubtotal,

            calculationValid
                ? formatMoney(grossCents)
                : "Unavailable"

        );

        setText(

            refundDiscount,

            calculationValid
                ? formatDiscount(discountCents)
                : "Unavailable"

        );

        setText(

            refundSubtotal,

            calculationValid
                ? formatMoney(subtotalCents)
                : "Unavailable"

        );

        setText(

            refundTax,

            calculationValid
                ? formatMoney(taxCents)
                : "Unavailable"

        );

        setText(

            refundTotal,

            calculationValid
                ? formatMoney(totalCents)
                : "Unavailable"

        );


        // ======================================
        // CALCULATE LOYALTY ADJUSTMENTS
        // ======================================

        let loyaltyPreview = null;

        if (selectedCount === 0) {

            resetLoyaltyDisplay();

        } else if (calculationValid) {

            try {

                loyaltyPreview = calculateLoyaltyPreview(

                    subtotalCents,

                    discountCents

                );

                updateLoyaltyDisplay(loyaltyPreview);

            } catch (error) {

                invalidate(error.message);

                resetLoyaltyDisplay();

                setText(

                    loyaltyBalanceAfter,

                    "Unavailable"

                );

            }

        } else {

            resetLoyaltyDisplay();

            setText(

                loyaltyBalanceAfter,

                "Unavailable"

            );

        }


        // ======================================
        // UPDATE VALIDATION MESSAGE
        // ======================================

        showValidationMessage(

            selectedCount > 0

                ? firstError

                : ""

        );


        // ======================================
        // ENABLE OR DISABLE PROCESS BUTTON
        // ======================================

        processButton.disabled =

            submitting ||

            !valid ||

            !calculationValid ||

            totalItems === 0;


        // Return the current preview so that
        // the confirmation dialog can use it.

        return {

            valid:

                valid &&
                calculationValid &&
                totalItems > 0,

            totalItems,

            grossCents,

            discountCents,

            subtotalCents,

            taxCents,

            totalCents,

            loyaltyPreview

        };

    }


    // ==========================================
    // HANDLE FORM CHANGES
    // ==========================================

    form.addEventListener(

        "input",

        updateRefund

    );

    form.addEventListener(

        "change",

        updateRefund

    );


    // ==========================================
    // CONFIRM CUSTOMER RETURN
    // ==========================================

    form.addEventListener("submit", event => {

        const preview = updateRefund();

        if (

            submitting ||

            processButton.disabled ||

            !preview.valid ||

            !form.checkValidity()

        ) {

            event.preventDefault();

            return;

        }


        // ======================================
        // PREPARE CONFIRMATION MESSAGE
        // ======================================

        let confirmationMessage =

            "Confirm customer return?\n\n" +

            "Returned items: " +
            preview.totalItems +

            "\nGross subtotal: " +
            formatMoney(preview.grossCents) +

            "\nOriginal discount portion: " +
            formatDiscount(preview.discountCents) +

            "\nRefund subtotal: " +
            formatMoney(preview.subtotalCents) +

            "\nRefund tax: " +
            formatMoney(preview.taxCents) +

            "\nEstimated refund: " +
            formatMoney(preview.totalCents);


        // ======================================
        // ADD MEMBER LOYALTY INFORMATION
        // ======================================

        if (isMember && preview.loyaltyPreview) {

            const loyalty =
                preview.loyaltyPreview;

            confirmationMessage +=

                "\n\nLOYALTY ADJUSTMENTS\n" +

                "Current balance: " +
                formatPoints(loyalty.balanceBefore) +

                "\nPoints reversed: " +
                formatSignedPoints(-loyalty.reversed) +

                "\nPoints restored: " +
                formatSignedPoints(loyalty.restored) +

                "\nEstimated final balance: " +
                formatPoints(loyalty.balanceAfter);

            if (loyalty.balanceAfter < 0) {

                confirmationMessage +=

                    "\n\nWarning: This return may leave " +

                    "the customer with a negative " +

                    "loyalty balance.";

            }

        }


        confirmationMessage +=

            "\n\nThe server will verify the final " +

            "refund and loyalty adjustments." +

            "\n\nThis will update return records " +

            "and eligible inventory.";


        // ======================================
        // REQUEST USER CONFIRMATION
        // ======================================

        const confirmed = window.confirm(

            confirmationMessage

        );

        if (!confirmed) {

            event.preventDefault();

            return;

        }


        // ======================================
        // PREVENT REPEATED FORM SUBMISSION
        // ======================================

        submitting = true;

        processButton.disabled = true;

        processButton.textContent =
            "Processing Return...";

        form.setAttribute(

            "aria-busy",

            "true"

        );

    });


    // ==========================================
    // HANDLE BROWSER BACK NAVIGATION
    // ==========================================

    window.addEventListener("pageshow", event => {

        if (event.persisted) {

            submitting = false;

            processButton.textContent =
                "Process Return";

            form.removeAttribute("aria-busy");

            updateRefund();

        }

    });


    // ==========================================
    // INITIALIZE RETURN INTERFACE
    // ==========================================

    updateRefund();

});
