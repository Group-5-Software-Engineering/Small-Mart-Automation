const reportExportService = require(
    "../services/reportExportService"
);

async function downloadCSV(req, res) {

    const reportType = req.params.reportType;

    const period = req.query.period || "thisMonth";

    const startDate = req.query.startDate || "";

    const endDate = req.query.endDate || "";

    if (
        !Object.hasOwn(
            reportExportService.REPORT_NAMES,
            reportType
        )
    ) {
        return res.status(400).send(
            "Invalid report type."
        );
    }

    if (
        [period, startDate, endDate].some(
            value => typeof value !== "string"
        )
    ) {
        return res.status(400).send(
            "Invalid reporting parameters."
        );
    }

    try {

        const result =
            await reportExportService.exportReport(
                reportType,
                period,
                startDate,
                endDate
            );

        res.setHeader(
            "Content-Type",
            "text/csv; charset=utf-8"
        );

        res.setHeader(
            "Content-Disposition",
            `attachment; filename="${result.filename}"`
        );

        res.setHeader(
            "Cache-Control",
            "no-store"
        );

        res.setHeader(
            "X-Content-Type-Options",
            "nosniff"
        );

        return res.send(result.content);

    } catch (error) {

        console.error(
            "[REPORT EXPORT]",
            error.message
        );

        return res.status(400).send(
            "Unable to export report. Check the reporting period and try again."
        );

    }
}

module.exports = {
    downloadCSV
};
