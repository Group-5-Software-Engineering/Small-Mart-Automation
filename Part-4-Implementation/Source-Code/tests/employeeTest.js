require("dotenv").config();

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const Employee = require("../models/employee");
const Role = require("../models/role");

const employeeService = require(
    "../services/employeeService"
);

// ==========================================
// TEST DATABASE CONFIGURATION
// ==========================================

const TEST_DATABASE = "smallMartAutomationTest";

const TEST_URI =
    "mongodb://127.0.0.1:27017/" +
    TEST_DATABASE +
    "?replicaSet=rs0";

let passed = 0;
let failed = 0;

let testEmployeeId = null;

const testEmail =
    `employee-test-${randomUUID()}@example.com`;

// ==========================================
// TEST HELPERS
// ==========================================

async function runTest(name, operation) {

    try {

        await operation();

        passed++;

        console.log(`[PASS] ${name}`);

    } catch (error) {

        failed++;

        console.error(`[FAIL] ${name}`);

        console.error(error.message);
    }
}

// ==========================================
// MAIN TEST FUNCTION
// ==========================================

async function main() {

    try {

        console.log("\n========================================");
        console.log("EMPLOYEE MANAGEMENT BACKEND TEST");
        console.log("========================================\n");

        await mongoose.connect(TEST_URI);

        // Safety protection:
        // Never run mutation tests in the main database.

        if (
            mongoose.connection.name !==
            TEST_DATABASE
        ) {

            throw new Error(
                "Unsafe database connection. Test stopped."
            );
        }

        console.log(
            "Connected to:",
            mongoose.connection.name
        );

        await Employee.init();

        await Role.init();

        // ==========================================
        // FIND EXISTING TEST EMPLOYEES AND ROLES
        // ==========================================

        const managerRole = await Role.findOne({
            name: "manager"
        });

        const cashierRole = await Role.findOne({
            name: "cashier"
        });

        const inventoryRole = await Role.findOne({
            name: "inventoryClerk"
        });

        assert.ok(managerRole, "Manager role missing.");

        assert.ok(cashierRole, "Cashier role missing.");

        assert.ok(
            inventoryRole,
            "Inventory Clerk role missing."
        );

        const manager = await Employee.findOne({
            role: managerRole._id,
            status: "active"
        });

        const cashier = await Employee.findOne({
            role: cashierRole._id,
            status: "active"
        });

        assert.ok(manager, "Active manager missing.");

        assert.ok(cashier, "Active cashier missing.");

        const managerId = manager._id;

        const originalStats =
            await employeeService.getEmployeeStats();

        console.log("\nOriginal employee statistics:");

        console.log(originalStats);

        console.log("\nRunning tests...\n");

        const employeeData = {

            name: "Test Employee",

            email: testEmail,

            phone: "4165550199",

            roleId: cashierRole._id.toString(),

            password: "TestEmployee@123",

            confirmPassword: "TestEmployee@123"
        };

        // ==========================================
        // TEST 1: RETRIEVE EMPLOYEES
        // ==========================================

        await runTest(
            "Retrieve existing employees",
            async () => {

                const employees =
                    await employeeService.getEmployees();

                assert.ok(employees.length >= 3);

                employees.forEach(employee => {

                    assert.equal(
                        employee.password,
                        undefined
                    );
                });
            }
        );

        // ==========================================
        // TEST 2: RETRIEVE ROLES
        // ==========================================

        await runTest(
            "Retrieve available roles",
            async () => {

                const roles =
                    await employeeService.getRoles();

                assert.equal(roles.length, 3);

                const names = roles.map(
                    role => role.name
                );

                assert.ok(names.includes("manager"));

                assert.ok(names.includes("cashier"));

                assert.ok(
                    names.includes("inventoryClerk")
                );
            }
        );

        // ==========================================
        // TEST 3: REGISTER EMPLOYEE
        // ==========================================

        await runTest(
            "Register new employee",
            async () => {

                const employee =
                    await employeeService.registerEmployee(
                        employeeData,
                        managerId
                    );

                testEmployeeId = employee._id;

                assert.equal(
                    employee.name,
                    "Test Employee"
                );

                assert.equal(
                    employee.email,
                    testEmail
                );

                assert.equal(
                    employee.role.name,
                    "cashier"
                );

                assert.equal(
                    employee.status,
                    "active"
                );

                assert.equal(
                    employee.password,
                    undefined
                );
            }
        );

        if (!testEmployeeId) {

            throw new Error(
                "Registration failed. Remaining tests stopped."
            );
        }

        // ==========================================
        // TEST 4: PASSWORD HASHING
        // ==========================================

        await runTest(
            "Password stored securely as bcrypt hash",
            async () => {

                const employee =
                    await Employee.findById(
                        testEmployeeId
                    ).select("+password");

                assert.notEqual(
                    employee.password,
                    employeeData.password
                );

                const valid = await bcrypt.compare(
                    employeeData.password,
                    employee.password
                );

                assert.equal(valid, true);
            }
        );

        // ==========================================
        // TEST 5: DUPLICATE EMAIL
        // ==========================================

        await runTest(
            "Reject duplicate email",
            async () => {

                await assert.rejects(
                    () =>
                        employeeService.registerEmployee(
                            employeeData,
                            managerId
                        ),
                    /email already exists/i
                );
            }
        );

        // ==========================================
        // TEST 6: INVALID EMAIL
        // ==========================================

        await runTest(
            "Reject invalid email",
            async () => {

                await assert.rejects(
                    () =>
                        employeeService.registerEmployee(
                            {
                                ...employeeData,
                                email: "invalid-email"
                            },
                            managerId
                        ),
                    /valid email/i
                );
            }
        );

        // ==========================================
        // TEST 7: SHORT PASSWORD
        // ==========================================

        await runTest(
            "Reject short password",
            async () => {

                await assert.rejects(
                    () =>
                        employeeService.registerEmployee(
                            {
                                ...employeeData,
                                password: "123",
                                confirmPassword: "123"
                            },
                            managerId
                        ),
                    /at least 8 characters/i
                );
            }
        );

        // ==========================================
        // TEST 8: PASSWORD MISMATCH
        // ==========================================

        await runTest(
            "Reject mismatched passwords",
            async () => {

                await assert.rejects(
                    () =>
                        employeeService.registerEmployee(
                            {
                                ...employeeData,
                                confirmPassword:
                                    "DifferentPassword@123"
                            },
                            managerId
                        ),
                    /passwords do not match/i
                );
            }
        );

        // ==========================================
        // TEST 9: INVALID ROLE
        // ==========================================

        await runTest(
            "Reject invalid role",
            async () => {

                await assert.rejects(
                    () =>
                        employeeService.registerEmployee(
                            {
                                ...employeeData,
                                roleId:
                                    new mongoose.Types.ObjectId()
                            },
                            managerId
                        ),
                    /valid employee role/i
                );
            }
        );

        // ==========================================
        // TEST 10: SEARCH EMPLOYEE
        // ==========================================

        await runTest(
            "Search employee by email",
            async () => {

                const employees =
                    await employeeService.getEmployees(
                        testEmail
                    );

                assert.equal(employees.length, 1);

                assert.equal(
                    employees[0].email,
                    testEmail
                );
            }
        );

        // ==========================================
        // TEST 11: FILTER BY ROLE
        // ==========================================

        await runTest(
            "Filter employees by cashier role",
            async () => {

                const employees =
                    await employeeService.getEmployees(
                        "",
                        "cashier",
                        "active"
                    );

                assert.ok(
                    employees.some(
                        employee =>
                            String(employee._id) ===
                            String(testEmployeeId)
                    )
                );

                employees.forEach(employee => {

                    assert.equal(
                        employee.role.name,
                        "cashier"
                    );

                    assert.equal(
                        employee.status,
                        "active"
                    );
                });
            }
        );

        // ==========================================
        // TEST 12: UPDATE EMPLOYEE
        // ==========================================

        await runTest(
            "Update employee information",
            async () => {

                const employee =
                    await employeeService.updateEmployee(
                        testEmployeeId,
                        {
                            name: "Updated Test Employee",
                            email: testEmail,
                            phone: "4165550188",
                            roleId: cashierRole._id
                        },
                        managerId
                    );

                assert.equal(
                    employee.name,
                    "Updated Test Employee"
                );

                assert.equal(
                    employee.phone,
                    "4165550188"
                );
            }
        );

        // ==========================================
        // TEST 13: CHANGE EMPLOYEE ROLE
        // ==========================================

        await runTest(
            "Change employee role",
            async () => {

                const employee =
                    await employeeService.updateEmployee(
                        testEmployeeId,
                        {
                            name: "Updated Test Employee",
                            email: testEmail,
                            phone: "4165550188",
                            roleId: inventoryRole._id
                        },
                        managerId
                    );

                assert.equal(
                    employee.role.name,
                    "inventoryClerk"
                );
            }
        );

        // ==========================================
        // TEST 14: DEACTIVATE EMPLOYEE
        // ==========================================

        await runTest(
            "Deactivate employee",
            async () => {

                const employee =
                    await employeeService.toggleEmployeeStatus(
                        testEmployeeId,
                        managerId
                    );

                assert.equal(
                    employee.status,
                    "inactive"
                );
            }
        );

        // ==========================================
        // TEST 15: REACTIVATE EMPLOYEE
        // ==========================================

        await runTest(
            "Reactivate employee",
            async () => {

                const employee =
                    await employeeService.toggleEmployeeStatus(
                        testEmployeeId,
                        managerId
                    );

                assert.equal(
                    employee.status,
                    "active"
                );
            }
        );

        // ==========================================
        // TEST 16: RESET PASSWORD
        // ==========================================

        await runTest(
            "Reset employee password",
            async () => {

                const newPassword =
                    "UpdatedPassword@456";

                const result =
                    await employeeService.resetEmployeePassword(
                        testEmployeeId,
                        {
                            password: newPassword,
                            confirmPassword: newPassword
                        },
                        managerId
                    );

                assert.equal(
                    result.password,
                    undefined
                );

                const employee =
                    await Employee.findById(
                        testEmployeeId
                    ).select("+password");

                assert.equal(
                    await bcrypt.compare(
                        newPassword,
                        employee.password
                    ),
                    true
                );

                assert.equal(
                    await bcrypt.compare(
                        employeeData.password,
                        employee.password
                    ),
                    false
                );
            }
        );

        // ==========================================
        // TEST 17: SELF-DEACTIVATION PROTECTION
        // ==========================================

        await runTest(
            "Prevent manager self-deactivation",
            async () => {

                await assert.rejects(
                    () =>
                        employeeService.toggleEmployeeStatus(
                            managerId,
                            managerId
                        ),
                    /cannot deactivate your own account/i
                );

                const currentManager =
                    await Employee.findById(managerId);

                assert.equal(
                    currentManager.status,
                    "active"
                );
            }
        );

        // ==========================================
        // TEST 18: SELF-ROLE CHANGE PROTECTION
        // ==========================================

        await runTest(
            "Prevent manager self-role change",
            async () => {

                await assert.rejects(
                    () =>
                        employeeService.updateEmployee(
                            managerId,
                            {
                                name: manager.name,
                                email: manager.email,
                                phone: manager.phone || "",
                                roleId: cashierRole._id
                            },
                            managerId
                        ),
                    /cannot change your own role/i
                );

                const currentManager =
                    await Employee.findById(
                        managerId
                    ).populate("role");

                assert.equal(
                    currentManager.role.name,
                    "manager"
                );
            }
        );

        // ==========================================
        // TEST 19: UNAUTHORIZED ACCESS
        // ==========================================

        await runTest(
            "Reject unauthorized employee management",
            async () => {

                await assert.rejects(
                    () =>
                        employeeService.registerEmployee(
                            employeeData,
                            cashier._id
                        ),
                    /only active managers/i
                );

                await assert.rejects(
                    () =>
                        employeeService.toggleEmployeeStatus(
                            testEmployeeId,
                            cashier._id
                        ),
                    /only active managers/i
                );

                await assert.rejects(
                    () =>
                        employeeService.updateEmployee(
                            testEmployeeId,
                            {
                                name: "Unauthorized Update",
                                email: testEmail,
                                phone: "",
                                roleId: cashierRole._id
                            },
                            cashier._id
                        ),
                    /only active managers/i
                );

                await assert.rejects(
                    () =>
                        employeeService.resetEmployeePassword(
                            testEmployeeId,
                            {
                                password: "Unauthorized@123",
                                confirmPassword:
                                    "Unauthorized@123"
                            },
                            cashier._id
                        ),
                    /only active managers/i
                );
            }
        );

        // ==========================================
        // TEST 20: EMPLOYEE STATISTICS
        // ==========================================

        await runTest(
            "Verify employee statistics",
            async () => {

                const stats =
                    await employeeService.getEmployeeStats();

                assert.equal(
                    stats.totalEmployees,
                    originalStats.totalEmployees + 1
                );

                assert.equal(
                    stats.activeEmployees,
                    originalStats.activeEmployees + 1
                );

                assert.equal(
                    stats.inventoryClerks,
                    originalStats.inventoryClerks + 1
                );

                assert.equal(
                    stats.managers,
                    originalStats.managers
                );

                assert.equal(
                    stats.cashiers,
                    originalStats.cashiers
                );

                console.log("\nUpdated statistics:");

                console.log(stats);
            }
        );

    } catch (error) {

        failed++;

        console.error(
            "\nTest execution error:",
            error.message
        );

    } finally {

        // ==========================================
        // REMOVE ONLY THE TEMPORARY TEST EMPLOYEE
        // ==========================================

        try {

            if (
                mongoose.connection.readyState === 1 &&
                mongoose.connection.name === TEST_DATABASE
            ) {

                const cleanup =
                    await Employee.deleteOne({
                        email: testEmail
                    });

                console.log(
                    "\nTemporary test employees removed:",
                    cleanup.deletedCount
                );

                console.log("\nFinal employee statistics:");

                console.log(
                    await employeeService.getEmployeeStats()
                );
            }

        } catch (error) {

            failed++;

            console.error(
                "Cleanup failed:",
                error.message
            );

        } finally {

            await mongoose.disconnect();
        }

        console.log("\n========================================");

        console.log("EMPLOYEE TEST SUMMARY");

        console.log("========================================");

        console.log("Passed:", passed);

        console.log("Failed:", failed);

        console.log("Total:", passed + failed);

        if (failed === 0 && passed === 20) {

            console.log(
                "\nALL EMPLOYEE MANAGEMENT TESTS PASSED"
            );

        } else {

            console.log(
                "\nEMPLOYEE MANAGEMENT TESTS FAILED"
            );

            process.exitCode = 1;
        }

        console.log("========================================\n");
    }
}

main();
