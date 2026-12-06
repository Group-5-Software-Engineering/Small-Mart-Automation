const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const Employee = require("../models/employee");
const Role = require("../models/role");

// ==========================================
// CONSTANTS
// ==========================================

const ALLOWED_ROLES = [
    "manager",
    "cashier",
    "inventoryClerk"
];

const ALLOWED_STATUSES = [
    "active",
    "inactive"
];

const SALT_ROUNDS = 12;

// ==========================================
// VALIDATION HELPERS
// ==========================================

function validateId(id, label = "Employee ID") {
    if (!mongoose.isObjectIdOrHexString(id)) {
        throw new Error(`Invalid ${label}.`);
    }
}

function escapeRegex(value) {
    return value.replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
    );
}

function validateName(value) {
    if (typeof value !== "string") {
        throw new Error("Employee name is required.");
    }

    const name = value.trim();

    if (name.length < 2 || name.length > 100) {
        throw new Error(
            "Employee name must contain 2 to 100 characters."
        );
    }

    return name;
}

function validateEmail(value) {
    if (typeof value !== "string") {
        throw new Error("Email address is required.");
    }

    const email = value.trim().toLowerCase();

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (
        email.length > 254 ||
        !emailPattern.test(email)
    ) {
        throw new Error(
            "Please enter a valid email address."
        );
    }

    return email;
}

function validatePhone(value) {
    if (
        value === undefined ||
        value === null ||
        value === ""
    ) {
        return "";
    }

    if (typeof value !== "string") {
        throw new Error("Invalid phone number.");
    }

    const phone = value
        .trim()
        .replace(/[\s()+.-]/g, "");

    if (!/^\d{10,15}$/.test(phone)) {
        throw new Error(
            "Phone number must contain 10 to 15 digits."
        );
    }

    return phone;
}

function validatePassword(password) {
    if (
        typeof password !== "string" ||
        password.length < 8
    ) {
        throw new Error(
            "Password must contain at least 8 characters."
        );
    }

    // bcrypt processes a maximum of 72 bytes.
    if (Buffer.byteLength(password, "utf8") > 72) {
        throw new Error(
            "Password must not exceed 72 bytes."
        );
    }

    return password;
}

// ==========================================
// VERIFY MANAGER PERMISSION
// ==========================================

async function verifyManager(managerId, session = null) {
    validateId(managerId, "manager ID");

    const manager = await Employee
        .findById(managerId)
        .populate("role")
        .session(session);

    if (
        !manager ||
        manager.status !== "active" ||
        manager.role?.name !== "manager"
    ) {
        throw new Error(
            "Only active managers can manage employees."
        );
    }

    return manager;
}

// ==========================================
// FIND VALID ROLE
// ==========================================

async function findRole(roleId, session = null) {
    validateId(roleId, "role ID");

    const role = await Role
        .findById(roleId)
        .session(session);

    if (
        !role ||
        !ALLOWED_ROLES.includes(role.name)
    ) {
        throw new Error(
            "Please select a valid employee role."
        );
    }

    return role;
}

// ==========================================
// REGISTER EMPLOYEE
// ==========================================

async function registerEmployee(data, managerId) {
    await verifyManager(managerId);

    const name = validateName(data.name);
    const email = validateEmail(data.email);
    const phone = validatePhone(data.phone);
    const password = validatePassword(data.password);

    const role = await findRole(data.roleId);

    if (password !== data.confirmPassword) {
        throw new Error("Passwords do not match.");
    }

    const existingEmployee = await Employee.findOne({
        email
    });

    if (existingEmployee) {
        throw new Error(
            "An employee with this email already exists."
        );
    }

    const hashedPassword = await bcrypt.hash(
        password,
        SALT_ROUNDS
    );

    try {
        const employee = await Employee.create({
            name,
            email,
            phone,
            password: hashedPassword,
            role: role._id,
            status: "active"
        });

        // Retrieve without exposing the password hash.
        return await getEmployeeById(employee._id);

    } catch (error) {
        if (error.code === 11000) {
            throw new Error(
                "An employee with this email already exists."
            );
        }

        throw error;
    }
}

// ==========================================
// GET EMPLOYEES
// ==========================================

async function getEmployees(
    search = "",
    roleName = "",
    status = ""
) {
    const filter = {};

    const searchValue = String(search)
        .trim()
        .slice(0, 200);

    if (searchValue) {
        const pattern = new RegExp(
            escapeRegex(searchValue),
            "i"
        );

        filter.$or = [
            { name: pattern },
            { email: pattern },
            { phone: pattern }
        ];
    }

    if (roleName) {
        if (!ALLOWED_ROLES.includes(roleName)) {
            throw new Error("Invalid role filter.");
        }

        const role = await Role.findOne({
            name: roleName
        });

        if (!role) {
            return [];
        }

        filter.role = role._id;
    }

    if (status) {
        if (!ALLOWED_STATUSES.includes(status)) {
            throw new Error("Invalid status filter.");
        }

        filter.status = status;
    }

    return await Employee.find(filter)
        .select("-password")
        .populate("role", "name permissions")
        .sort({
            createdAt: -1,
            name: 1
        })
        .lean();
}

// ==========================================
// GET EMPLOYEE DETAILS
// ==========================================

async function getEmployeeById(employeeId) {
    validateId(employeeId);

    const employee = await Employee
        .findById(employeeId)
        .select("-password")
        .populate("role", "name permissions")
        .lean();

    if (!employee) {
        throw new Error("Employee not found.");
    }

    return employee;
}

// ==========================================
// PROTECT LAST ACTIVE MANAGER
// ==========================================

async function protectLastManager(
    employee,
    session
) {
    if (
        employee.role?.name !== "manager" ||
        employee.status !== "active"
    ) {
        return;
    }

    const activeManagers = await Employee
        .countDocuments({
            role: employee.role._id,
            status: "active"
        })
        .session(session);

    if (activeManagers <= 1) {
        throw new Error(
            "The last active manager cannot be removed."
        );
    }
}

// ==========================================
// MANAGER ACCOUNT TRANSACTION
// ==========================================

async function runManagerTransaction(
    managerId,
    operation
) {
    const session = await mongoose.startSession();

    try {
        return await session.withTransaction(
            async () => {

                // Serialize sensitive manager-account
                // changes using the shared manager role.
                const managerRole =
                    await Role.findOneAndUpdate(
                        { name: "manager" },
                        { $inc: { __v: 1 } },
                        {
                            session,
                            returnDocument: "after"
                        }
                    );

                if (!managerRole) {
                    throw new Error(
                        "Manager role not found."
                    );
                }

                await verifyManager(
                    managerId,
                    session
                );

                return await operation(session);
            }
        );

    } finally {
        await session.endSession();
    }
}

// ==========================================
// UPDATE EMPLOYEE INFORMATION
// ==========================================

async function updateEmployee(
    employeeId,
    data,
    managerId
) {
    validateId(employeeId);

    const name = validateName(data.name);
    const email = validateEmail(data.email);
    const phone = validatePhone(data.phone);

    try {
        await runManagerTransaction(
            managerId,
            async session => {

                const employee = await Employee
                    .findById(employeeId)
                    .populate("role")
                    .session(session);

                if (!employee) {
                    throw new Error(
                        "Employee not found."
                    );
                }

                const newRole = await findRole(
                    data.roleId,
                    session
                );

                const isSelf =
                    String(employee._id) ===
                    String(managerId);

                const roleChanged =
                    String(employee.role?._id) !==
                    String(newRole._id);

                if (isSelf && roleChanged) {
                    throw new Error(
                        "You cannot change your own role."
                    );
                }

                if (
                    roleChanged &&
                    employee.role?.name === "manager"
                ) {
                    await protectLastManager(
                        employee,
                        session
                    );
                }

                const duplicateEmail =
                    await Employee.findOne({
                        email,
                        _id: {
                            $ne: employeeId
                        }
                    }).session(session);

                if (duplicateEmail) {
                    throw new Error(
                        "This email is already used by another employee."
                    );
                }

                employee.name = name;
                employee.email = email;
                employee.phone = phone;
                employee.role = newRole._id;

                await employee.save({ session });
            }
        );

        return await getEmployeeById(employeeId);

    } catch (error) {
        if (error.code === 11000) {
            throw new Error(
                "This email is already used by another employee."
            );
        }

        throw error;
    }
}

// ==========================================
// ACTIVATE OR DEACTIVATE EMPLOYEE
// ==========================================

async function toggleEmployeeStatus(
    employeeId,
    managerId
) {
    validateId(employeeId);

    await runManagerTransaction(
        managerId,
        async session => {

            const employee = await Employee
                .findById(employeeId)
                .populate("role")
                .session(session);

            if (!employee) {
                throw new Error(
                    "Employee not found."
                );
            }

            if (
                String(employee._id) ===
                String(managerId)
            ) {
                throw new Error(
                    "You cannot deactivate your own account."
                );
            }

            if (employee.status === "active") {

                await protectLastManager(
                    employee,
                    session
                );

                employee.status = "inactive";

            } else {

                employee.status = "active";
            }

            await employee.save({ session });
        }
    );

    return await getEmployeeById(employeeId);
}

// ==========================================
// RESET EMPLOYEE PASSWORD
// ==========================================

async function resetEmployeePassword(
    employeeId,
    data,
    managerId
) {
    await verifyManager(managerId);

    validateId(employeeId);

    if (String(employeeId) === String(managerId)) {
        throw new Error(
            "This function is for resetting other employees' passwords."
        );
    }

    const password = validatePassword(
        data.password
    );

    if (password !== data.confirmPassword) {
        throw new Error(
            "Passwords do not match."
        );
    }

    const hashedPassword = await bcrypt.hash(
        password,
        SALT_ROUNDS
    );

    const employee = await Employee.findByIdAndUpdate(
        employeeId,
        {
            $set: {
                password: hashedPassword
            }
        },
        {
            returnDocument: "after",
            runValidators: true
        }
    ).select("-password");

    if (!employee) {
        throw new Error("Employee not found.");
    }

    return await getEmployeeById(employeeId);
}

// ==========================================
// GET EMPLOYEE STATISTICS
// ==========================================

async function getEmployeeStats() {
    const employees = await Employee.find()
        .select("role status")
        .populate("role", "name")
        .lean();

    const stats = {
        totalEmployees: employees.length,
        activeEmployees: 0,
        inactiveEmployees: 0,
        managers: 0,
        cashiers: 0,
        inventoryClerks: 0,
        activeManagers: 0
    };

    employees.forEach(employee => {

        if (employee.status === "active") {
            stats.activeEmployees++;
        }

        if (employee.status === "inactive") {
            stats.inactiveEmployees++;
        }

        switch (employee.role?.name) {

            case "manager":

                stats.managers++;

                if (employee.status === "active") {
                    stats.activeManagers++;
                }

                break;

            case "cashier":

                stats.cashiers++;

                break;

            case "inventoryClerk":

                stats.inventoryClerks++;

                break;
        }
    });

    return stats;
}

// ==========================================
// GET AVAILABLE ROLES
// ==========================================

async function getRoles() {
    return await Role.find({
        name: {
            $in: ALLOWED_ROLES
        }
    })
        .select("name permissions")
        .sort({ name: 1 })
        .lean();
}

// ==========================================
// EXPORT SERVICE FUNCTIONS
// ==========================================

module.exports = {
    registerEmployee,
    getEmployees,
    getEmployeeById,
    updateEmployee,
    toggleEmployeeStatus,
    resetEmployeePassword,
    getEmployeeStats,
    getRoles
};
