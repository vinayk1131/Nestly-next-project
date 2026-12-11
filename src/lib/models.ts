import mongoose, { Schema } from "mongoose";

const propertySchema = new Schema({
  name: { type: String, required: true, unique: true },
  address: { type: String, required: true },
  city: { type: String, required: true },
  total_beds: { type: Number, default: 0 },
  status: { type: String, default: "Active" },
}, { collection: "properties" });

const roomSchema = new Schema({
  property_id: { type: Schema.Types.ObjectId, ref: "Property", required: true },
  name: { type: String, required: true },
  capacity: { type: Number, required: true },
  occupied: { type: Number, default: 0 },
  reserved: { type: Number, default: 0 },
  status: { type: String, default: "Available" },
  rent: { type: Number, default: 0 },
}, { collection: "rooms" });
roomSchema.index({ property_id: 1, name: 1 }, { unique: true });

const residentSchema = new Schema({
  name: { type: String, required: true },
  phone: { type: String, required: true, unique: true },
  email: { type: String, default: "" },
  room: { type: String, default: "" },
  property: { type: String, default: "" },
  status: { type: String, default: "Active" },
  balance: { type: Number, default: 0 },
  check_in: Date,
  avatar: { type: String, default: "" },
}, { collection: "residents" });

const paymentSchema = new Schema({
  resident_id: { type: Schema.Types.ObjectId, ref: "Resident" },
  resident_name: { type: String, required: true },
  amount: { type: Number, required: true },
  method: { type: String, required: true },
  status: { type: String, default: "Completed" },
  date: { type: Date, required: true },
  reference: { type: String, unique: true, sparse: true },
}, { collection: "payments" });

const complaintSchema = new Schema({
  resident_name: { type: String, required: true },
  category: { type: String, required: true },
  title: { type: String, required: true },
  status: { type: String, default: "Open" },
  priority: { type: String, default: "Medium" },
  date: { type: Date, required: true },
}, { collection: "complaints" });

const settingSchema = new Schema({
  _id: { type: String, required: true },
  value: { type: String, required: true },
}, { collection: "settings", versionKey: false });

const invoiceSchema = new Schema({
  resident_id: { type: Schema.Types.ObjectId, ref: "Resident", required: true },
  resident_name: { type: String, required: true },
  cycle: { type: String, required: true },
  amount: { type: Number, required: true },
  paid_amount: { type: Number, default: 0 },
  due_date: { type: Date, required: true },
  status: { type: String, default: "Due" },
}, { collection: "invoices" });
invoiceSchema.index({ resident_id: 1, cycle: 1 }, { unique: true });

const expenseSchema = new Schema({
  category: { type: String, required: true },
  description: { type: String, required: true },
  amount: { type: Number, required: true },
  vendor: { type: String, default: "" },
  date: { type: Date, required: true },
}, { collection: "expenses" });

const attendanceSchema = new Schema({
  resident_id: { type: Schema.Types.ObjectId, ref: "Resident", required: true },
  resident_name: { type: String, required: true },
  date: { type: Date, required: true },
  status: { type: String, required: true },
  note: { type: String, default: "" },
}, { collection: "attendance" });
attendanceSchema.index({ resident_id: 1, date: 1 }, { unique: true });

const leaveRequestSchema = new Schema({
  resident_id: { type: Schema.Types.ObjectId, ref: "Resident", required: true },
  resident_name: { type: String, required: true },
  from_date: { type: Date, required: true },
  to_date: { type: Date, required: true },
  reason: { type: String, required: true },
  status: { type: String, default: "Pending" },
  created_at: { type: Date, required: true },
}, { collection: "leave_requests" });

const visitorSchema = new Schema({
  visitor_name: { type: String, required: true },
  resident_name: { type: String, required: true },
  phone: { type: String, default: "" },
  purpose: { type: String, default: "" },
  entry_time: { type: Date, required: true },
  exit_time: Date,
  status: { type: String, default: "Inside" },
}, { collection: "visitors" });

const allocationHistorySchema = new Schema({
  resident_id: { type: Schema.Types.ObjectId, ref: "Resident", required: true },
  action: { type: String, required: true },
  from_property: String,
  from_room: String,
  to_property: String,
  to_room: String,
  created_at: { type: Date, required: true },
}, { collection: "allocation_history" });

const announcementSchema = new Schema({
  title: { type: String, required: true },
  message: { type: String, required: true },
  audience: { type: String, default: "All residents" },
  created_at: { type: Date, required: true },
}, { collection: "announcements" });

const importJobSchema = new Schema({
  status: { type: String, default: "queued" },
  csv: { type: String, required: true },
  fileName: { type: String, required: true },
  file_size_bytes: { type: Number, required: true },
  notification_email: { type: String, required: true },
  total: { type: Number, default: 0 },
  imported: { type: Number, default: 0 },
  skipped: { type: Number, default: 0 },
  errors: String,
  failure_message: String,
  created_at: { type: Date, default: Date.now },
  completed_at: Date,
}, { collection: "resident_import_jobs", suppressReservedKeysWarning: true });

export const Property = mongoose.models.Property || mongoose.model("Property", propertySchema);
export const Room = mongoose.models.Room || mongoose.model("Room", roomSchema);
export const Resident = mongoose.models.Resident || mongoose.model("Resident", residentSchema);
export const Payment = mongoose.models.Payment || mongoose.model("Payment", paymentSchema);
export const Complaint = mongoose.models.Complaint || mongoose.model("Complaint", complaintSchema);
export const Setting = mongoose.models.Setting || mongoose.model("Setting", settingSchema);
export const Invoice = mongoose.models.Invoice || mongoose.model("Invoice", invoiceSchema);
export const Expense = mongoose.models.Expense || mongoose.model("Expense", expenseSchema);
export const Attendance = mongoose.models.Attendance || mongoose.model("Attendance", attendanceSchema);
export const LeaveRequest = mongoose.models.LeaveRequest || mongoose.model("LeaveRequest", leaveRequestSchema);
export const Visitor = mongoose.models.Visitor || mongoose.model("Visitor", visitorSchema);
export const AllocationHistory = mongoose.models.AllocationHistory || mongoose.model("AllocationHistory", allocationHistorySchema);
export const Announcement = mongoose.models.Announcement || mongoose.model("Announcement", announcementSchema);
export const ResidentImportJob = mongoose.models.ResidentImportJob || mongoose.model("ResidentImportJob", importJobSchema);
