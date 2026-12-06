require("dotenv").config();

const mongoose = require("mongoose");

const assert = require("node:assert/strict");

const {
    escapeCSV,
    generateCSV,
    exportReport
} = require("../services/reportExportService");

async function runTests() {

    try {

        await mongoose.connect(process.env.MONGO_URI);

        console.log("MongoDB connected.");

        assert.equal(escapeCSV(123), "123");

        assert.equal(
            escapeCSV('Hello "World"'),
            '"Hello ""World"""'
        );

        assert.equal(
            escapeCSV("Milk, Bread"),
            '"Milk, Bread"'
        );

        assert.equal(
            escapeCSV("=1+1"),
            "\"'=1+1\""
        );

        assert.equal(
            escapeCSV(null),
            '""'
        );

        assert.ok(
            generateCSV([["Name", "Price"]])
                .startsWith("\uFEFF")
        );

        console.log(
            "PASSED: CSV formatting and formula protection"
        );

        const reports = [
            "overview",
            "sales",
            "returns",
            "inventory",
            "purchases",
            "customers"
        ];

        for (const type of reports) {

            const result = await exportReport(
                type,
                "allTime"
            );

            assert.ok(
                result.filename.endsWith(".csv")
            );

            assert.ok(
                result.content.includes(
                    "SMALL MART AUTOMATION"
                )
            );

            assert.ok(
                result.content.length > 100
            );

            console.log(
                `PASSED: ${type} CSV export`
            );
        }

        await assert.rejects(
            () => exportReport(
                "invalid",
                "allTime"
            )
        );

        console.log(
            "PASSED: Invalid report rejected"
        );

        const emptyReport = await exportReport(
            "sales",
            "custom",
            "2020-01-01",
            "2020-01-03"
        );

        assert.ok(emptyReport.content);

        console.log(
            "PASSED: Empty reporting period"
        );

        console.log(
            "\nALL REPORT EXPORT TESTS PASSED"
        );

    } catch (error) {

        console.error(
            "TEST FAILED:",
            error.message
        );

        process.exitCode = 1;

    } finally {

        await mongoose.disconnect();

    }
}

runTests();
