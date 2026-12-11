"use client";

import { useEffect, useState } from "react";
import { LARGE_IMPORT_FILE_BYTES, MAX_IMPORT_FILE_BYTES, MAX_IMPORT_RECORDS, shouldQueueImport } from "@/lib/import-policy";
import {
  Bell, Building2, ChevronDown, CircleHelp, LayoutDashboard, Menu, Plus,
  ReceiptIndianRupee, Search, Settings, TicketCheck, Users, X,
  BedDouble, ArrowUpRight, ArrowDownRight, IndianRupee, Wrench,
  CheckCircle2, Clock3, MoreHorizontal, Download, SlidersHorizontal, ClipboardCheck,
  DoorOpen, Megaphone
} from "lucide-react";

type Resident = { id:string; name:string; phone:string; email:string; room:string; property:string; status:string; balance:number; check_in:string; avatar:string };
type Payment = { id:string; resident_name:string; amount:number; method:string; status:string; date:string; reference:string };
type Complaint = { id:string; resident_name:string; category:string; title:string; status:string; priority:string; date:string };
type Room = { id:string; property_id:string; name:string; capacity:number; occupied:number; reserved:number; status:string; rent:number };
type Property = { id:string; name:string; address:string; city:string; total_beds:number; status:string };
type Invoice = { id:string; resident_id:string; resident_name:string; cycle:string; amount:number; paid_amount:number; due_date:string; status:string };
type Expense = { id:string; category:string; description:string; amount:number; vendor:string; date:string };
type Attendance = { id:string; resident_id:string; resident_name:string; date:string; status:string; note:string };
type LeaveRequest = { id:string; resident_id:string; resident_name:string; from_date:string; to_date:string; reason:string; status:string };
type Visitor = { id:string; visitor_name:string; resident_name:string; phone:string; purpose:string; entry_time:string; exit_time:string|null; status:string };
type Announcement = { id:string; title:string; message:string; audience:string; created_at:string };

const nav = [
  {label:"Overview", icon:LayoutDashboard},
  {label:"Properties", icon:Building2},
  {label:"Residents", icon:Users},
  {label:"Rooms & Beds", icon:BedDouble},
  {label:"Finance", icon:ReceiptIndianRupee},
  {label:"Maintenance", icon:Wrench},
  {label:"Daily operations", icon:ClipboardCheck},
  {label:"Announcements", icon:Megaphone},
  {label:"Reports", icon:TicketCheck},
];

function inr(amount:number) {
  return new Intl.NumberFormat("en-IN", { style:"currency", currency:"INR", maximumFractionDigits:0 }).format(amount);
}

export default function Home() {
  const [active, setActive] = useState("Overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [modal, setModal] = useState<"resident"|"transfer"|"payment"|"complaint"|"property"|"room"|"help"|"expense"|"attendance"|"leave"|"visitor"|"announcement"|"import"|null>(null);
  const [residents, setResidents] = useState<Resident[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [visitors, setVisitors] = useState<Visitor[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [showNotifications, setShowNotifications] = useState(false);
  const [selectedProperty, setSelectedProperty] = useState<string | null>(null);
  const [transferResident, setTransferResident] = useState<Resident | null>(null);

  async function load() {
    const res = await fetch("/api/overview");
    const data = await res.json();
    setResidents(data.residents || []);
    setPayments(data.payments || []);
    setComplaints(data.complaints || []);
    setRooms(data.rooms || []);
    setProperties(data.properties || []);
    setInvoices(data.invoices || []);
    setExpenses(data.expenses || []);
    setAttendance(data.attendance || []);
    setLeaves(data.leaves || []);
    setVisitors(data.visitors || []);
    setAnnouncements(data.announcements || []);
  }

  useEffect(() => {
    fetch("/api/overview")
      .then(async response => {
        if (!response.ok) throw new Error("Could not load overview data");
        return response.json();
      })
      .then(data => {
        setResidents(data.residents || []);
        setPayments(data.payments || []);
        setComplaints(data.complaints || []);
        setRooms(data.rooms || []);
        setProperties(data.properties || []);
        setInvoices(data.invoices || []);
        setExpenses(data.expenses || []);
        setAttendance(data.attendance || []);
        setLeaves(data.leaves || []);
        setVisitors(data.visitors || []);
        setAnnouncements(data.announcements || []);
      })
      .catch(() => setNotice("Could not load application data. Refresh to try again."));
  }, []);

  async function submit(kind:"resident"|"payment"|"complaint", form:HTMLFormElement) {
    const body = Object.fromEntries(new FormData(form).entries());
    const endpoint = kind === "resident" ? "/api/residents" : kind === "payment" ? "/api/payments" : "/api/complaints";
    const res = await fetch(endpoint, {method:"POST", headers:{ "Content-Type":"application/json" }, body:JSON.stringify(body)});
    if (!res.ok) {
      const data = await res.json();
      setNotice(data.error || "Could not save");
      return;
    }
    await load();
    setModal(null);
    setNotice(kind === "resident" ? "Resident added successfully" : kind === "payment" ? "Payment recorded successfully" : "Complaint submitted");
    setTimeout(() => setNotice(""), 3000);
  }

  async function submitInventory(kind:"property"|"room", form:HTMLFormElement) {
    const body = Object.fromEntries(new FormData(form).entries());
    const res = await fetch(`/api/${kind === "property" ? "properties" : "rooms"}`, {
      method:"POST", headers:{ "Content-Type":"application/json" }, body:JSON.stringify(body)
    });
    const data = await res.json();
    if (!res.ok) {
      setNotice(data.error || `Could not save ${kind}`);
      return;
    }
    await load();
    setModal(null);
    setNotice(`${kind === "property" ? "Property" : "Room"} added successfully`);
    setTimeout(() => setNotice(""), 3000);
  }

  async function updateComplaint(id:string, status:string) {
    const res = await fetch("/api/complaints", {
      method:"PATCH", headers:{ "Content-Type":"application/json" }, body:JSON.stringify({id,status})
    });
    const data = await res.json();
    if (!res.ok) {
      setNotice(data.error || "Could not update complaint");
      return;
    }
    await load();
    setNotice(`Complaint marked ${status.toLowerCase()}`);
    setTimeout(() => setNotice(""), 3000);
  }

  async function updateResident(id:string,status:string) {
    const res=await fetch("/api/residents",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,status})});
    const data=await res.json();
    if(!res.ok){setNotice(data.error||"Could not update resident");return;}
    await load();
    setNotice(status==="Active"?"Resident checked in":status==="Checked out"?"Resident checked out":`Resident marked ${status.toLowerCase()}`);
    setTimeout(()=>setNotice(""),3000);
  }

  async function submitTransfer(form:HTMLFormElement) {
    if (!transferResident) return;
    const body=Object.fromEntries(new FormData(form).entries());
    const res=await fetch("/api/residents",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:transferResident.id,action:"transfer",room_id:body.room_id})});
    const data=await res.json();
    if(!res.ok){setNotice(data.error||"Could not transfer resident");return;}
    await load();
    setModal(null);
    setTransferResident(null);
    setNotice("Resident transferred successfully");
    setTimeout(()=>setNotice(""),3000);
  }

  async function updateRoom(id:string,status:string) {
    const res=await fetch("/api/rooms",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,status})});
    const data=await res.json();
    if(!res.ok){setNotice(data.error||"Could not update room");return;}
    await load();
    setNotice(status==="Maintenance"?"Room blocked for maintenance":"Room returned to inventory");
    setTimeout(()=>setNotice(""),3000);
  }

  async function submitOperation(type:"expense"|"attendance"|"leave"|"visitor"|"announcement",form:HTMLFormElement) {
    const body=Object.fromEntries(new FormData(form).entries());
    const endpoint=type==="leave"?"leaves":type==="announcement"?"announcements":type;
    const res=await fetch(`/api/${endpoint}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
    const data=await res.json();
    if(!res.ok){setNotice(data.error||"Could not save operation");return;}
    await load();
    setModal(null);
    setNotice(type==="expense"?"Expense recorded":type==="attendance"?"Attendance saved":type==="leave"?"Leave request submitted":type==="visitor"?"Visitor checked in":"Announcement published");
    setTimeout(()=>setNotice(""),3000);
  }

  async function runOperationAction(id:string,action:"review-leave"|"visitor-exit",status?:string) {
    const isLeaveReview=action==="review-leave";
    const res=await fetch(isLeaveReview?"/api/leaves":"/api/visitors",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(isLeaveReview?{id,status}:{id})});
    const data=await res.json();
    if(!res.ok){setNotice(data.error||"Could not complete action");return;}
    await load();
    setNotice("Record updated");
    setTimeout(()=>setNotice(""),3000);
  }

  async function generateInvoices(cycle:string) {
    const res=await fetch("/api/invoices",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({cycle})});
    const data=await res.json();
    if(!res.ok){setNotice(data.error||"Could not generate invoices");return;}
    await load();
    setNotice(`${data.created} invoices generated; ${data.skipped} already exist or have no rent`);
    setTimeout(()=>setNotice(""),5000);
  }

  async function saveSettings(form:HTMLFormElement) {
    const body = Object.fromEntries(new FormData(form).entries());
    const res = await fetch("/api/settings", {
      method:"PUT", headers:{ "Content-Type":"application/json" }, body:JSON.stringify(body)
    });
    const data = await res.json();
    if (!res.ok) {
      setNotice(data.error || "Could not save settings");
      return;
    }
    setNotice("Settings saved");
    setTimeout(() => setNotice(""), 3000);
  }

  function exportRows(filename:string, headers:string[], rows:string[][]) {
    const escape = (value:string) => `"${value.replaceAll('"', '""')}"`;
    const csv = [headers, ...rows].map(row => row.map(escape).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], {type:"text/csv;charset=utf-8"}));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const sellableRooms=rooms.filter(room=>room.status!=="Maintenance");
  const occupiedBeds = sellableRooms.reduce((sum, room) => sum + room.occupied, 0);
  const sellableBeds = sellableRooms.reduce((sum, room) => sum + room.capacity, 0);
  const overdue = residents.filter(r => r.balance > 0).reduce((sum, r) => sum + r.balance, 0);

  return (
    <div className="app-shell">
      {sidebarOpen && <button aria-label="Close menu" className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><Building2 size={20}/></div>
          <span>Nestly</span>
        </div>
        <nav className="side-nav">
          <p className="nav-label">MANAGEMENT</p>
          {nav.map((item) => (
            <button key={item.label} className={active === item.label ? "nav-item active" : "nav-item"} onClick={() => {setActive(item.label); setSidebarOpen(false);}}>
              <item.icon size={18}/>
              <span>{item.label}</span>
              {item.label === "Maintenance" && complaints.filter(c => c.status !== "Resolved").length > 0 &&
                <b className="nav-badge">{complaints.filter(c => c.status !== "Resolved").length}</b>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className={`nav-item ${active === "Settings" ? "active" : ""}`} onClick={() => setActive("Settings")}><Settings size={18}/><span>Settings</span></button>
          <button className="nav-item" onClick={() => setModal("help")}><CircleHelp size={18}/><span>Help & Support</span></button>
          <button className="profile profile-button" onClick={() => setActive("Settings")}>
            <div className="profile-avatar">RS</div>
            <div><strong>Rajesh Sharma</strong><small>Owner</small></div>
            <ChevronDown size={15}/>
          </button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <button className="menu-button" aria-label="Open menu" onClick={() => setSidebarOpen(true)}><Menu size={20}/></button>
          <div className="search-box">
            <Search size={17}/>
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search residents, rooms, payments..." />
            <kbd>⌘ K</kbd>
          </div>
          <div className="top-actions">
            <div className="notification-wrap">
              <button className="icon-button" aria-label="Notifications" onClick={() => setShowNotifications(!showNotifications)}><Bell size={19}/><i /></button>
              {showNotifications && <div className="notification-popover"><strong>Notifications</strong><p>{complaints.filter(c => c.status !== "Resolved").length} complaints need attention</p><p>{residents.filter(r => r.balance > 0).length} residents have outstanding dues</p><button className="text-button" onClick={() => {setActive("Maintenance");setShowNotifications(false)}}>Open maintenance</button></div>}
            </div>
            <button className="primary-button" onClick={() => setModal(active === "Finance" ? "payment" : active === "Maintenance" ? "complaint" : active === "Properties" ? "property" : active === "Rooms & Beds" ? "room" : active === "Daily operations" ? "attendance" : active === "Announcements" ? "announcement" : "resident")}>
              <Plus size={17}/> {active === "Finance" ? "Record payment" : active === "Maintenance" ? "New complaint" : active === "Properties" ? "Add property" : active === "Rooms & Beds" ? "Add room" : active === "Daily operations" ? "Record attendance" : active === "Announcements" ? "New announcement" : "Add resident"}
            </button>
          </div>
        </header>

        {notice && <div className="toast"><CheckCircle2 size={17}/>{notice}</div>}

        <div className="content">
          {active === "Overview" && <Overview
            residents={residents} payments={payments} complaints={complaints} rooms={rooms} properties={properties}
            occupiedBeds={occupiedBeds} sellableBeds={sellableBeds} overdue={overdue}
            setActive={setActive} search={search}
            onMore={() => setActive("Reports")}
          />}
          {active === "Residents" && <ResidentsView residents={residents} search={search} setModal={() => setModal("resident")} setImport={()=>setModal("import")} onTransfer={resident=>{setTransferResident(resident);setModal("transfer")}} exportRows={exportRows} onUpdate={updateResident} />}
          {active === "Properties" && <PropertiesView properties={properties} rooms={rooms} search={search} onAdd={() => setModal("property")} onManage={(id) => {setSelectedProperty(id);setActive("Rooms & Beds")}} />}
          {active === "Rooms & Beds" && <RoomsView rooms={rooms.filter(r => (selectedProperty === null || r.property_id === selectedProperty) && `${r.name} ${properties.find(p=>p.id===r.property_id)?.name ?? ""}`.toLowerCase().includes(search.toLowerCase()))} properties={properties} selectedProperty={selectedProperty} onPropertyChange={setSelectedProperty} onAdd={() => setModal("room")} onUpdate={updateRoom} />}
          {active === "Finance" && <FinanceView payments={payments} residents={residents} search={search} setModal={() => setModal("payment")} exportRows={exportRows} invoices={invoices} expenses={expenses} onGenerate={generateInvoices} onExpense={() => setModal("expense")} />}
          {active === "Maintenance" && <MaintenanceView complaints={complaints.filter(c=>`${c.title} ${c.resident_name} ${c.category} ${c.status}`.toLowerCase().includes(search.toLowerCase()))} setModal={() => setModal("complaint")} onUpdate={updateComplaint} />}
          {active === "Daily operations" && <OperationsView residents={residents} attendance={attendance} leaves={leaves} visitors={visitors} onAction={runOperationAction} onAddAttendance={()=>setModal("attendance")} onAddLeave={()=>setModal("leave")} onAddVisitor={()=>setModal("visitor")} />}
          {active === "Announcements" && <AnnouncementsView announcements={announcements} onAdd={()=>setModal("announcement")} />}
          {active === "Reports" && <ReportsView residents={residents} payments={payments} rooms={rooms} properties={properties} />}
          {active === "Settings" && <SettingsView onSave={saveSettings} />}
        </div>
      </main>

      {modal && <Modal title={modal === "resident" ? "Add new resident" : modal === "transfer" ? `Transfer ${transferResident?.name ?? "resident"}` : modal === "payment" ? "Record payment" : modal === "complaint" ? "Submit complaint" : modal === "property" ? "Add property" : modal === "room" ? "Add room" : modal === "expense" ? "Record expense" : modal === "attendance" ? "Record attendance" : modal === "leave" ? "Request leave" : modal === "visitor" ? "Register visitor" : modal === "announcement" ? "New announcement" : modal === "import" ? "Import residents from CSV" : "Help & Support"} onClose={() => {setModal(null);setTransferResident(null)}}>
        {modal === "resident" && <ResidentForm properties={properties} rooms={rooms} onSubmit={(form) => submit("resident", form)} onCancel={() => setModal(null)} />}
        {modal === "transfer" && transferResident && <ResidentTransferForm resident={transferResident} properties={properties} rooms={rooms} onSubmit={submitTransfer} onCancel={()=>{setModal(null);setTransferResident(null)}} />}
        {modal === "payment" && <PaymentForm residents={residents} onSubmit={(form) => submit("payment", form)} onCancel={() => setModal(null)} />}
        {modal === "complaint" && <ComplaintForm residents={residents} onSubmit={(form) => submit("complaint", form)} onCancel={() => setModal(null)} />}
        {modal === "property" && <PropertyForm onSubmit={(form) => submitInventory("property", form)} onCancel={() => setModal(null)} />}
        {modal === "room" && <RoomForm properties={properties} onSubmit={(form) => submitInventory("room", form)} onCancel={() => setModal(null)} />}
        {modal === "help" && <HelpPanel onClose={() => setModal(null)} />}
        {modal === "expense" && <ExpenseForm onSubmit={form=>submitOperation("expense",form)} onCancel={()=>setModal(null)} />}
        {modal === "attendance" && <AttendanceForm residents={residents} onSubmit={form=>submitOperation("attendance",form)} onCancel={()=>setModal(null)} />}
        {modal === "leave" && <LeaveForm residents={residents} onSubmit={form=>submitOperation("leave",form)} onCancel={()=>setModal(null)} />}
        {modal === "visitor" && <VisitorForm residents={residents} onSubmit={form=>submitOperation("visitor",form)} onCancel={()=>setModal(null)} />}
        {modal === "announcement" && <AnnouncementForm onSubmit={form=>submitOperation("announcement",form)} onCancel={()=>setModal(null)} />}
        {modal === "import" && <ResidentImport onCancel={()=>setModal(null)} onImported={async count=>{await load();setModal(null);setNotice(`${count} residents imported successfully`);setTimeout(()=>setNotice(""),4000)}} />}
      </Modal>}
    </div>
  );
}

function PageHead({title, subtitle, action}: {title:string; subtitle:string; action?:React.ReactNode}) {
  return <div className="page-head"><div><h1>{title}</h1><p>{subtitle}</p></div>{action}</div>;
}

function Overview({residents,payments,complaints,rooms,properties,occupiedBeds,sellableBeds,overdue,setActive,search,onMore}:{residents:Resident[];payments:Payment[];complaints:Complaint[];rooms:Room[];properties:Property[];occupiedBeds:number;sellableBeds:number;overdue:number;setActive:(v:string)=>void;search:string;onMore:()=>void}) {
  const occupancy = sellableBeds ? Math.round((occupiedBeds/sellableBeds)*100) : 0;
  const recent = [...payments].sort((a,b) => b.id.localeCompare(a.id)).slice(0,4);
  const pendingResidents=residents.filter(r=>r.status==="Pending");
  const urgentComplaint=complaints.find(c=>c.status!=="Resolved"&&c.priority==="High");
  const availableRoom=rooms.find(r=>r.occupied<r.capacity);
  return <>
    <PageHead title="Welcome back, Rajesh" subtitle={`Here’s what’s happening across ${properties.length} properties today.`} />
    <section className="metrics-grid">
      <Metric label="Occupancy" value={`${occupancy}%`} detail={`${occupiedBeds} of ${sellableBeds} configured beds`} tone="blue" icon={<BedDouble size={20}/>} />
      <Metric label="Active residents" value={String(residents.filter(r => r.status === "Active").length)} detail={`Across ${properties.length} properties`} tone="green" icon={<Users size={20}/>} />
      <Metric label="Outstanding dues" value={inr(overdue)} detail={`${residents.filter(r => r.balance > 0).length} resident balances`} tone="orange" icon={<IndianRupee size={20}/>} />
      <Metric label="Open complaints" value={String(complaints.filter(c => c.status !== "Resolved").length)} detail={`${complaints.filter(c => c.status==="Open"&&c.priority==="High").length} high priority`} tone="red" icon={<Wrench size={20}/>} />
    </section>

    <section className="dashboard-grid">
      <div className="card occupancy-card">
        <div className="card-head"><div><h2>Occupancy overview</h2><p>Current bed status across properties</p></div><button className="text-button" onClick={() => setActive("Rooms & Beds")}>View details <ArrowUpRight size={15}/></button></div>
        <div className="occupancy-content">
          <div className="donut" style={{"--pct":`${occupancy * 3.6}deg`} as React.CSSProperties}><div><strong>{occupancy}%</strong><span>Occupied</span></div></div>
          <div className="legend">
            <LegendDot color="#4f46e5" label="Occupied" value={occupiedBeds}/>
            <LegendDot color="#10b981" label="Available" value={sellableBeds-occupiedBeds}/>
          </div>
        </div>
      </div>

      <div className="card tasks-card">
        <div className="card-head"><div><h2>Today’s priorities</h2><p>Items needing immediate action</p></div><button className="icon-button small" aria-label="View reports" onClick={onMore}><MoreHorizontal size={18}/></button></div>
        <div className="priority-list">
          <Priority icon={<Clock3 size={17}/>} tone="orange" title={`${residents.filter(r=>r.balance>0).length} resident balances outstanding`} detail={`${inr(overdue)} total balance`} onClick={() => setActive("Finance")}/>
          <Priority icon={<Users size={17}/>} tone="blue" title={`${pendingResidents.length} pending resident check-ins`} detail={pendingResidents[0]?.name||"No pending arrivals"} onClick={() => setActive("Residents")}/>
          <Priority icon={<Wrench size={17}/>} tone="red" title={urgentComplaint?.title||"No high-priority open complaints"} detail={urgentComplaint?`${urgentComplaint.resident_name} · ${urgentComplaint.category}`:"Open maintenance queue"} onClick={() => setActive("Maintenance")}/>
          <Priority icon={<BedDouble size={17}/>} tone="green" title={availableRoom?`Room ${availableRoom.name} has space`:"No configured beds available"} detail={availableRoom?`${availableRoom.capacity-availableRoom.occupied} vacant bed(s)`:"Review room inventory"} onClick={() => setActive("Rooms & Beds")}/>
        </div>
      </div>
    </section>

    <section className="bottom-grid">
      <div className="card table-card">
        <div className="card-head"><div><h2>Recent payments</h2><p>Latest rent and fee transactions</p></div><button className="text-button" onClick={() => setActive("Finance")}>View all <ArrowUpRight size={15}/></button></div>
        <div className="table-wrap">
          <table><thead><tr><th>Resident</th><th>Amount</th><th>Method</th><th>Status</th><th>Date</th></tr></thead>
            <tbody>{recent.map(p => <tr key={p.id}><td><div className="person"><span className="mini-avatar">{p.resident_name.split(" ").map(n=>n[0]).join("")}</span><strong>{p.resident_name}</strong></div></td><td>{inr(p.amount)}</td><td>{p.method}</td><td><Status status={p.status}/></td><td className="muted">{p.date}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
      <div className="card recent-card">
        <div className="card-head"><div><h2>Recent residents</h2><p>Newest move-ins</p></div><button className="text-button" onClick={() => setActive("Residents")}>View all</button></div>
        <div className="resident-list">
          {residents.slice(0,4).filter(r => r.name.toLowerCase().includes(search.toLowerCase())).map(r => <div className="resident-row" key={r.id}><span className="resident-avatar">{r.avatar}</span><div><strong>{r.name}</strong><small>{r.room} · {r.property}</small></div><Status status={r.status}/></div>)}
        </div>
      </div>
    </section>
  </>;
}

function Metric({label,value,detail,tone,icon,trend,up}:{label:string;value:string;detail:string;tone:string;icon:React.ReactNode;trend?:string;up?:boolean}) {
  return <div className="metric-card"><div className={`metric-icon ${tone}`}>{icon}</div><div className="metric-top"><span>{label}</span>{trend&&<div className={up ? "trend up" : "trend"}>{up ? <ArrowUpRight size={13}/> : <ArrowDownRight size={13}/>} {trend}</div>}</div><strong className="metric-value">{value}</strong><small>{detail}</small></div>;
}

function LegendDot({color,label,value}:{color:string;label:string;value:number}) {
  return <div className="legend-row"><span className="dot" style={{background:color}}/><span>{label}</span><strong>{value}</strong></div>;
}

function Priority({icon,tone,title,detail,onClick}:{icon:React.ReactNode;tone:string;title:string;detail:string;onClick:()=>void}) {
  return <button className="priority-row" onClick={onClick}><span className={`priority-icon ${tone}`}>{icon}</span><div><strong>{title}</strong><small>{detail}</small></div><ArrowUpRight size={16}/></button>;
}

function Status({status}:{status:string}) {
  const key = status.toLowerCase().replace(" ","-");
  return <span className={`status ${key}`}>{status}</span>;
}

function ResidentsView({residents,search,setModal,setImport,onTransfer,exportRows,onUpdate}:{residents:Resident[];search:string;setModal:()=>void;setImport:()=>void;onTransfer:(resident:Resident)=>void;exportRows:(filename:string,headers:string[],rows:string[][])=>void;onUpdate:(id:string,status:string)=>void}) {
  const [filter, setFilter] = useState("All residents");
  const [dueOnly, setDueOnly] = useState(false);
  const filtered = residents.filter(r => `${r.name} ${r.room} ${r.property} ${r.phone} ${r.email}`.toLowerCase().includes(search.toLowerCase()))
    .filter(r => filter === "All residents" || (filter === "Checked out" ? r.status === "Checked out" : r.status === filter))
    .filter(r => !dueOnly || r.balance > 0);
  return <>
    <PageHead title="Residents" subtitle={`${filtered.length} residents shown`} action={<div className="head-actions"><button className="secondary-button" onClick={setImport}>Import CSV</button><button className="secondary-button" onClick={() => exportRows("nestly-residents.csv",["Name","Phone","Email","Property","Room","Status","Balance"],filtered.map(r=>[r.name,r.phone,r.email,r.property,r.room,r.status,String(r.balance)]))}><Download size={16}/> Export</button><button className="primary-button" onClick={setModal}><Plus size={17}/> Add resident</button></div>} />
    <div className="card table-card full-table">
      <div className="table-tools"><div className="filter-tabs">{["All residents","Active","Notice given","Pending","Checked out"].map(item=><button key={item} className={filter===item?"active":""} onClick={()=>setFilter(item)}>{item}</button>)}</div><button className={`secondary-button ${dueOnly?"selected":""}`} onClick={()=>setDueOnly(!dueOnly)}><SlidersHorizontal size={16}/> {dueOnly ? "Showing dues" : "Overdue only"}</button></div>
      <div className="table-wrap"><table><thead><tr><th>Resident</th><th>Property</th><th>Room</th><th>Phone</th><th>Status</th><th>Balance</th><th>Lifecycle</th></tr></thead>
        <tbody>{filtered.map(r => <tr key={r.id}><td><div className="person"><span className="resident-avatar">{r.avatar}</span><div><strong>{r.name}</strong><small>{r.email}</small></div></div></td><td>{r.property}</td><td>{r.room || "Unassigned"}</td><td>{r.phone}</td><td><Status status={r.status}/></td><td className={r.balance > 0 ? "due" : ""}>{r.balance > 0 ? inr(r.balance) : "—"}</td><td><div className="resident-actions">{r.status==="Pending"?<button className="text-button" onClick={()=>onUpdate(r.id,"Active")}>Check in</button>:r.status==="Active"?<><button className="text-button" onClick={()=>onTransfer(r)}>Transfer</button><button className="text-button" onClick={()=>onUpdate(r.id,"Notice given")}>Give notice</button><button className="text-button checkout" onClick={()=>onUpdate(r.id,"Checked out")}>Check out</button></>:r.status==="Checked out"?<span className="muted">Closed</span>:<><button className="text-button" onClick={()=>onUpdate(r.id,"Active")}>Reactivate</button><button className="text-button" onClick={()=>onTransfer(r)}>Transfer</button><button className="text-button checkout" onClick={()=>onUpdate(r.id,"Checked out")}>Check out</button></>}</div></td></tr>)}</tbody>
      </table></div>
    </div>
  </>;
}

function PropertiesView({properties,rooms,search,onAdd,onManage}:{properties:Property[];rooms:Room[];search:string;onAdd:()=>void;onManage:(id:string)=>void}) {
  const filtered=properties.filter(p=>`${p.name} ${p.address} ${p.city}`.toLowerCase().includes(search.toLowerCase()));
  return <><PageHead title="Properties" subtitle="Manage your hostel and PG portfolio" action={<button className="primary-button" onClick={onAdd}><Plus size={17}/> Add property</button>}/><div className="property-grid">{filtered.map(p => {const propertyRooms=rooms.filter(room=>room.property_id===p.id);const sellable=propertyRooms.filter(room=>room.status!=="Maintenance");const capacity=sellable.reduce((sum,room)=>sum+room.capacity,0);const occupied=sellable.reduce((sum,room)=>sum+room.occupied,0);const maintenance=propertyRooms.filter(room=>room.status==="Maintenance").reduce((sum,room)=>sum+room.capacity,0);return <div className="card property-card" key={p.id}><div className="property-icon"><Building2 size={22}/></div><div className="property-status"><Status status={p.status}/></div><h2>{p.name}</h2><p>{p.address}, {p.city}</p><div className="property-stats"><div><strong>{p.total_beds}</strong><span>Total beds</span></div><div><strong>{occupied}</strong><span>Occupied</span></div><div><strong>{Math.max(0,capacity-occupied)}</strong><span>Sellable vacant</span></div></div><p className="property-maintenance">{maintenance} beds under maintenance</p><button className="text-button" onClick={()=>onManage(p.id)}>Manage rooms <ArrowUpRight size={15}/></button></div>})}</div></>;
}

function RoomsView({rooms,properties,selectedProperty,onPropertyChange,onAdd,onUpdate}:{rooms:Room[];properties:Property[];selectedProperty:string|null;onPropertyChange:(id:string|null)=>void;onAdd:()=>void;onUpdate:(id:string,status:string)=>void}) {
  return <><PageHead title="Rooms & Beds" subtitle="Live inventory, occupancy and maintenance blocks" action={<button className="primary-button" onClick={onAdd}><Plus size={17}/> Add room</button>}/><div className="room-filters"><label>Property<select value={selectedProperty ?? ""} onChange={e=>onPropertyChange(e.target.value || null)}><option value="">All properties</option>{properties.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label></div><div className="room-grid">{rooms.map(r => <div className="card room-card" key={r.id}><div className="room-head"><div><h2>Room {r.name}</h2><small>{r.status}</small></div><button className="secondary-button room-status-action" onClick={()=>onUpdate(r.id,r.status==="Maintenance"?"Available":"Maintenance")}>{r.status==="Maintenance"?"Reopen":"Block room"}</button></div><div className="bed-row">{Array.from({length:r.capacity}).map((_,i)=><span key={i} className={i < r.occupied ? "bed occupied" : i<r.occupied+r.reserved?"bed reserved":r.status==="Maintenance"?"bed blocked":"bed"} title={i<r.occupied?"Occupied":i<r.occupied+r.reserved?"Reserved":r.status==="Maintenance"?"Blocked for maintenance":"Available"}><BedDouble size={18}/></span>)}</div><div className="room-foot"><span>{r.occupied} occupied · {r.reserved} reserved of {r.capacity}</span><strong>{inr(r.rent)}</strong></div></div>)}</div></>;
}

function FinanceView({payments,residents,search,setModal,exportRows,invoices,expenses,onGenerate,onExpense}:{payments:Payment[];residents:Resident[];search:string;setModal:()=>void;exportRows:(filename:string,headers:string[],rows:string[][])=>void;invoices:Invoice[];expenses:Expense[];onGenerate:(cycle:string)=>void;onExpense:()=>void}) {
  const filteredPayments=payments.filter(p=>`${p.resident_name} ${p.reference} ${p.method} ${p.status}`.toLowerCase().includes(search.toLowerCase()));
  const collected = filteredPayments.filter(p => p.status === "Completed").reduce((s,p)=>s+p.amount,0);
  const [cycle,setCycle]=useState(new Date().toISOString().slice(0,7));
  const [tab,setTab]=useState<"Payments"|"Invoices"|"Expenses">("Payments");
  return <><PageHead title="Finance" subtitle="Payments, invoices, dues and operating expenses" action={<div className="head-actions"><button className="secondary-button" onClick={onExpense}><Plus size={16}/> Expense</button><button className="primary-button" onClick={setModal}><Plus size={17}/> Record payment</button></div>}/><section className="metrics-grid"><Metric label="Collected" value={inr(collected)} detail="Recorded completed payments" tone="green" icon={<IndianRupee size={20}/>}/><Metric label="Pending payments" value={inr(filteredPayments.filter(p=>p.status==="Pending").reduce((s,p)=>s+p.amount,0))} detail="Awaiting confirmation" tone="orange" icon={<Clock3 size={20}/>}/><Metric label="Outstanding resident balances" value={inr(residents.reduce((s,r)=>s+r.balance,0))} detail="Current total resident balance" tone="red" icon={<ReceiptIndianRupee size={20}/>}/></section><div className="card table-card full-table"><div className="table-tools"><div className="filter-tabs">{(["Payments","Invoices","Expenses"] as const).map(x=><button key={x} className={tab===x?"active":""} onClick={()=>setTab(x)}>{x}</button>)}</div>{tab==="Invoices"?<div className="inline-controls"><input aria-label="Billing month" type="month" value={cycle} onChange={e=>setCycle(e.target.value)}/><button className="primary-button" onClick={()=>onGenerate(cycle)}><ReceiptIndianRupee size={15}/> Generate invoices</button></div>:tab==="Payments"?<button className="secondary-button" onClick={()=>exportRows("nestly-payments.csv",["Resident","Reference","Method","Amount","Status","Date"],filteredPayments.map(p=>[p.resident_name,p.reference,p.method,String(p.amount),p.status,p.date]))}><Download size={16}/> Export</button>:<button className="secondary-button" onClick={()=>exportRows("nestly-expenses.csv",["Category","Description","Amount","Vendor","Date"],expenses.map(e=>[e.category,e.description,String(e.amount),e.vendor,e.date]))}><Download size={16}/> Export</button>}</div>{tab==="Payments"?<div className="table-wrap"><table><thead><tr><th>Resident</th><th>Reference</th><th>Method</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead><tbody>{filteredPayments.map(p=><tr key={p.id}><td><strong>{p.resident_name}</strong></td><td>{p.reference}</td><td>{p.method}</td><td><strong>{inr(p.amount)}</strong></td><td><Status status={p.status}/></td><td>{p.date}</td></tr>)}</tbody></table></div>:tab==="Invoices"?<div className="table-wrap"><table><thead><tr><th>Resident</th><th>Cycle</th><th>Due date</th><th>Amount</th><th>Paid</th><th>Status</th></tr></thead><tbody>{invoices.map(i=><tr key={i.id}><td>{i.resident_name}</td><td>{i.cycle}</td><td>{i.due_date}</td><td>{inr(i.amount)}</td><td>{inr(i.paid_amount)}</td><td><Status status={i.status}/></td></tr>)}</tbody></table></div>:<div className="table-wrap"><table><thead><tr><th>Category</th><th>Description</th><th>Vendor</th><th>Amount</th><th>Date</th></tr></thead><tbody>{expenses.map(e=><tr key={e.id}><td>{e.category}</td><td>{e.description}</td><td>{e.vendor||"—"}</td><td>{inr(e.amount)}</td><td>{e.date}</td></tr>)}</tbody></table></div>}</div></>;
}

function MaintenanceView({complaints,setModal,onUpdate}:{complaints:Complaint[];setModal:()=>void;onUpdate:(id:string,status:string)=>void}) {
  return <><PageHead title="Maintenance" subtitle="Track repairs and resident complaints" action={<button className="primary-button" onClick={setModal}><Plus size={17}/> New complaint</button>}/><div className="complaint-grid">{complaints.map(c=><div className="card complaint-card" key={c.id}><div className="complaint-head"><span className={`priority-badge ${c.priority.toLowerCase()}`}>{c.priority}</span><Status status={c.status}/></div><h2>{c.title}</h2><p>{c.category} · {c.resident_name}</p><div className="complaint-foot"><span><Clock3 size={14}/> {c.date}</span>{c.status!=="Resolved"&&<button onClick={()=>onUpdate(c.id,c.status==="Open"?"In progress":"Resolved")}>{c.status==="Open"?"Start work":"Mark resolved"}</button>}</div></div>)}</div></>;
}

function OperationsView({residents,attendance,leaves,visitors,onAction,onAddAttendance,onAddLeave,onAddVisitor}:{residents:Resident[];attendance:Attendance[];leaves:LeaveRequest[];visitors:Visitor[];onAction:(id:string,action:"review-leave"|"visitor-exit",status?:string)=>void;onAddAttendance:()=>void;onAddLeave:()=>void;onAddVisitor:()=>void}) {
  const [tab,setTab]=useState<"Attendance"|"Leave"|"Visitors">("Attendance");
  return <><PageHead title="Daily operations" subtitle={`Roll call for ${residents.filter(r=>r.status==="Active").length} active residents · Leave approvals · Gate register`} action={<div className="head-actions"><button className="secondary-button" onClick={onAddLeave}>Request leave</button><button className="primary-button" onClick={tab==="Visitors"?onAddVisitor:onAddAttendance}><Plus size={16}/>{tab==="Visitors"?"Register visitor":"Mark attendance"}</button></div>}/><div className="card table-card full-table"><div className="table-tools"><div className="filter-tabs">{(["Attendance","Leave","Visitors"] as const).map(x=><button key={x} className={tab===x?"active":""} onClick={()=>setTab(x)}>{x}</button>)}</div><span className="muted">{tab==="Attendance"?"Daily roll call":tab==="Leave"?"Requests awaiting warden review":"People currently on premises"}</span></div>{tab==="Attendance"?<div className="table-wrap"><table><thead><tr><th>Resident</th><th>Date</th><th>Status</th><th>Note</th></tr></thead><tbody>{attendance.map(a=><tr key={a.id}><td>{a.resident_name}</td><td>{a.date}</td><td><Status status={a.status}/></td><td>{a.note||"—"}</td></tr>)}</tbody></table></div>:tab==="Leave"?<div className="table-wrap"><table><thead><tr><th>Resident</th><th>Dates</th><th>Reason</th><th>Status</th><th>Review</th></tr></thead><tbody>{leaves.map(l=><tr key={l.id}><td>{l.resident_name}</td><td>{l.from_date} – {l.to_date}</td><td>{l.reason}</td><td><Status status={l.status}/></td><td>{l.status==="Pending"?<div className="row-actions"><button className="text-button" onClick={()=>onAction(l.id,"review-leave","Approved")}>Approve</button><button className="text-button danger" onClick={()=>onAction(l.id,"review-leave","Rejected")}>Reject</button></div>:"—"}</td></tr>)}</tbody></table></div>:<div className="table-wrap"><table><thead><tr><th>Visitor</th><th>Host</th><th>Purpose</th><th>Entry</th><th>Status</th><th>Action</th></tr></thead><tbody>{visitors.map(v=><tr key={v.id}><td>{v.visitor_name}<small className="table-sub">{v.phone}</small></td><td>{v.resident_name}</td><td>{v.purpose||"—"}</td><td>{new Date(v.entry_time).toLocaleString("en-IN")}</td><td><Status status={v.status}/></td><td>{v.status==="Inside"?<button className="text-button" onClick={()=>onAction(v.id,"visitor-exit")}>Check out</button>:"—"}</td></tr>)}</tbody></table></div>}</div><div className="notice-banner"><DoorOpen size={18}/><span>Visitor entries and leave approvals are stored in the local demo database. Verify identity and follow your property’s manual safeguarding process.</span></div></>;
}

function AnnouncementsView({announcements,onAdd}:{announcements:Announcement[];onAdd:()=>void}) {
  return <><PageHead title="Announcements" subtitle="Publish notices for residents" action={<button className="primary-button" onClick={onAdd}><Plus size={17}/> New announcement</button>}/><div className="announcement-list">{announcements.length===0&&<div className="card empty-card">No announcements yet. Create one to share an update.</div>}{announcements.map(a=><article className="card announcement-card" key={a.id}><div className="announcement-meta"><span><Megaphone size={15}/>{a.audience}</span><time>{new Date(a.created_at).toLocaleString("en-IN")}</time></div><h2>{a.title}</h2><p>{a.message}</p></article>)}</div></>;
}

function ReportsView({residents,payments,rooms,properties}:{residents:Resident[];payments:Payment[];rooms:Room[];properties:Property[]}) {
  const months=Array.from({length:6},(_,index)=>{
    const date=new Date();date.setDate(1);date.setMonth(date.getMonth()-5+index);
    const key=`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}`;
    const amount=payments.filter(payment=>payment.status==="Completed"&&payment.date.startsWith(key)).reduce((sum,payment)=>sum+payment.amount,0);
    return {key,label:date.toLocaleDateString("en-IN",{month:"short",year:"2-digit"}),amount};
  });
  const peak=Math.max(1,...months.map(month=>month.amount));
  const totalCollected=payments.filter(payment=>payment.status==="Completed").reduce((sum,payment)=>sum+payment.amount,0);
  const sellableRooms=rooms.filter(room=>room.status!=="Maintenance");
  const totalBeds=sellableRooms.reduce((sum,room)=>sum+room.capacity,0);
  const occupied=sellableRooms.reduce((sum,room)=>sum+room.occupied,0);
  const exportCsv = () => {
    const csv = [
      ["Metric","Value"],
      ["Residents",String(residents.length)],
      ["Properties",String(properties.length)],
      ["Configured beds",String(totalBeds)],
      ["Occupied beds",String(occupied)],
      ["Collected payments (all recorded)",String(totalCollected)],
      ...payments.map(payment=>[`${payment.date} payment`,`${payment.resident_name},${payment.reference},${payment.amount},${payment.status}`]),
    ].map(row=>row.map(cell=>`"${cell.replaceAll('"','""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], {type:"text/csv"}));
    const a = document.createElement("a"); a.href=url; a.download="nestly-report.csv"; a.click(); URL.revokeObjectURL(url);
  };
  return <><PageHead title="Reports" subtitle="Reconciled operational totals from saved records" action={<button className="secondary-button" onClick={exportCsv}><Download size={16}/> Export CSV</button>}/><section className="metrics-grid"><Metric label="Collected payments" value={inr(totalCollected)} detail="All recorded completed payments" tone="green" icon={<IndianRupee size={20}/>}/><Metric label="Bed occupancy" value={`${totalBeds?Math.round(occupied/totalBeds*100):0}%`} detail={`${occupied} of ${totalBeds} sellable beds`} tone="blue" icon={<BedDouble size={20}/>}/><Metric label="Resident count" value={String(residents.length)} detail={`${properties.length} properties`} tone="orange" icon={<Users size={20}/>}/></section><div className="reports-grid"><div className="card report-card"><h2>Payments collected by month</h2><div className="bar-chart">{months.map(month=><div key={month.key} title={`${month.label}: ${inr(month.amount)}`}><span style={{height:`${month.amount/peak*100}%`}}/><small>{month.label}</small></div>)}</div></div><div className="card report-card"><h2>Property inventory</h2>{properties.map(p=>{const propertyRooms=rooms.filter(room=>room.property_id===p.id);const sellable=propertyRooms.filter(room=>room.status!=="Maintenance");const capacity=sellable.reduce((sum,room)=>sum+room.capacity,0);const occupiedBeds=sellable.reduce((sum,room)=>sum+room.occupied,0);return <div className="snapshot-row" key={p.id}><span>{p.name} · {occupiedBeds}/{capacity} occupied</span><strong>{p.total_beds} beds</strong></div>})}</div></div></>;
}

function SettingsView({onSave}:{onSave:(form:HTMLFormElement)=>void}) {
  const [values,setValues]=useState({organizationName:"Sharma Residency Services",currency:"INR",timezone:"Asia/Kolkata"});
  const [error,setError]=useState("");
  useEffect(()=>{fetch("/api/settings").then(async res=>{if(!res.ok)throw new Error("Could not load settings");return res.json()}).then(data=>setValues(data)).catch(()=>setError("Settings could not be loaded. Refresh and try again."))},[]);
  return <><PageHead title="Settings" subtitle="Configure organization preferences"/><form className="card settings-card" onSubmit={e=>{e.preventDefault();onSave(e.currentTarget)}}><h2>Organization</h2><label>Organization name<input name="organizationName" value={values.organizationName} onChange={e=>setValues({...values,organizationName:e.target.value})} required/></label><label>Default currency<select name="currency" value={values.currency} onChange={e=>setValues({...values,currency:e.target.value})}><option value="INR">INR — Indian Rupee</option></select></label><label>Timezone<select name="timezone" value={values.timezone} onChange={e=>setValues({...values,timezone:e.target.value})}><option value="Asia/Kolkata">Asia/Kolkata (IST)</option></select></label>{error&&<p className="form-error">{error}</p>}<button className="primary-button" type="submit">Save changes</button></form></>;
}

function Modal({title,onClose,children}:{title:string;onClose:()=>void;children:React.ReactNode}) {
  return <div className="modal-backdrop" role="dialog" aria-modal="true"><div className="modal"><div className="modal-head"><h2>{title}</h2><button className="icon-button" onClick={onClose}><X size={18}/></button></div>{children}</div></div>;
}

function ResidentForm({properties,rooms,onSubmit,onCancel}:{properties:Property[];rooms:Room[];onSubmit:(form:HTMLFormElement)=>void;onCancel:()=>void}) {
  const [property,setProperty]=useState(properties[0]?.name||"");
  const availableRooms=rooms.filter(room=>properties.find(p=>p.id===room.property_id)?.name===property&&room.status!=="Maintenance");
  return <form className="form" onSubmit={e=>{e.preventDefault();onSubmit(e.currentTarget)}}><div className="form-grid"><label>Full name<input name="name" required placeholder="Resident name"/></label><label>Phone number<input name="phone" required placeholder="+91 98765 43210"/></label><label>Email<input name="email" type="email" placeholder="resident@example.com"/></label><label>Property<select name="property" value={property} onChange={e=>setProperty(e.target.value)}>{properties.map(p=><option key={p.id}>{p.name}</option>)}</select></label><label>Assign room<select name="room"><option value="">Unassigned</option>{availableRooms.filter(room=>room.occupied+room.reserved<room.capacity).map(room=><option key={room.id} value={room.name}>{room.name} ({room.capacity-room.occupied-room.reserved} beds available)</option>)}</select></label><label>Opening balance<input name="balance" type="number" min="0" step="1" defaultValue="0"/></label></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={onCancel}>Cancel</button><button className="primary-button" type="submit">Add resident</button></div></form>;
}

function ResidentTransferForm({resident,properties,rooms,onSubmit,onCancel}:{resident:Resident;properties:Property[];rooms:Room[];onSubmit:(form:HTMLFormElement)=>void;onCancel:()=>void}) {
  const [property,setProperty]=useState(resident.property||properties[0]?.name||"");
  const destinations=rooms.filter(room=>
    properties.find(item=>item.id===room.property_id)?.name===property &&
    room.status!=="Maintenance" &&
    room.occupied+room.reserved<room.capacity &&
    !(resident.property===property&&resident.room===room.name)
  );
  return <form className="form" onSubmit={e=>{e.preventDefault();onSubmit(e.currentTarget)}}>
    <p className="import-instructions">The resident will move immediately. Their current room occupancy and destination capacity will be updated together.</p>
    <div className="form-grid">
      <label>Destination property<select value={property} onChange={e=>setProperty(e.target.value)}>{properties.map(item=><option key={item.id}>{item.name}</option>)}</select></label>
      <label>Available room<select name="room_id" required disabled={!destinations.length}><option value="">Choose a room</option>{destinations.map(room=><option key={room.id} value={room.id}>{room.name} ({room.capacity-room.occupied-room.reserved} beds available)</option>)}</select></label>
    </div>
    {!destinations.length&&<p className="form-error">No rooms with available beds in this property.</p>}
    <div className="modal-actions"><button type="button" className="secondary-button" onClick={onCancel}>Cancel</button><button className="primary-button" type="submit" disabled={!destinations.length}>Transfer resident</button></div>
  </form>;
}

function PaymentForm({residents,onSubmit,onCancel}:{residents:Resident[];onSubmit:(form:HTMLFormElement)=>void;onCancel:()=>void}) {
  return <form className="form" onSubmit={e=>{e.preventDefault();onSubmit(e.currentTarget)}}><div className="form-grid"><label>Resident<select name="resident_id" required>{residents.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label><label>Amount (₹)<input name="amount" type="number" min="1" step="1" required placeholder="12500"/></label><label>Payment method<select name="method"><option>UPI</option><option>Bank transfer</option><option>Cash</option><option>Card</option></select></label><label>Reference<input name="reference" placeholder="Optional transaction ID"/></label></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={onCancel}>Cancel</button><button className="primary-button" type="submit">Record payment</button></div></form>;
}
function ComplaintForm({residents,onSubmit,onCancel}:{residents:Resident[];onSubmit:(form:HTMLFormElement)=>void;onCancel:()=>void}) {
  return <form className="form" onSubmit={e=>{e.preventDefault();onSubmit(e.currentTarget)}}><div className="form-grid"><label>Resident<select name="resident_name" required>{residents.map(r=><option key={r.id}>{r.name}</option>)}</select></label><label>Category<select name="category"><option>Maintenance</option><option>Electrical</option><option>Housekeeping</option><option>Internet</option><option>General</option></select></label><label>Priority<select name="priority"><option>Medium</option><option>High</option><option>Low</option></select></label><label className="full">Issue title<input name="title" required placeholder="Describe the problem"/></label></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={onCancel}>Cancel</button><button className="primary-button" type="submit">Submit complaint</button></div></form>;
}
function PropertyForm({onSubmit,onCancel}:{onSubmit:(form:HTMLFormElement)=>void;onCancel:()=>void}) {
  return <form className="form" onSubmit={e=>{e.preventDefault();onSubmit(e.currentTarget)}}><div className="form-grid"><label>Property name<input name="name" required/></label><label>City<input name="city" required/></label><label className="full">Street address<input name="address" required/></label></div><p className="form-help">Add rooms after creating the property; bed capacity is calculated from its rooms.</p><div className="modal-actions"><button type="button" className="secondary-button" onClick={onCancel}>Cancel</button><button type="submit" className="primary-button">Add property</button></div></form>;
}
function RoomForm({properties,onSubmit,onCancel}:{properties:Property[];onSubmit:(form:HTMLFormElement)=>void;onCancel:()=>void}) {
  return <form className="form" onSubmit={e=>{e.preventDefault();onSubmit(e.currentTarget)}}><div className="form-grid"><label className="full">Property<select name="property_id" required>{properties.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Room name<input name="name" required placeholder="e.g. A-104"/></label><label>Bed capacity<input name="capacity" type="number" min="1" max="100" defaultValue="2" required/></label><label>Monthly rent per bed (₹)<input name="rent" type="number" min="0" step="1" defaultValue="10000" required/></label></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={onCancel}>Cancel</button><button type="submit" className="primary-button">Add room</button></div></form>;
}
function HelpPanel({onClose}:{onClose:()=>void}) {
  return <div className="help-panel"><p>Use the sidebar to manage residents, rooms, payments, and maintenance requests.</p><p>Records are stored in the configured MongoDB database.</p><a href="mailto:support@nestly.example">Email support</a><div className="modal-actions"><button className="primary-button" onClick={onClose}>Got it</button></div></div>;
}
function ExpenseForm({onSubmit,onCancel}:{onSubmit:(form:HTMLFormElement)=>void;onCancel:()=>void}) {
  return <form className="form" onSubmit={e=>{e.preventDefault();onSubmit(e.currentTarget)}}><div className="form-grid"><label>Category<select name="category"><option>Utilities</option><option>Maintenance</option><option>Food & mess</option><option>Housekeeping</option><option>Supplies</option><option>Other</option></select></label><label>Amount (₹)<input name="amount" type="number" min="1" step="1" required/></label><label className="full">Description<input name="description" required/></label><label className="full">Vendor / payee<input name="vendor"/></label></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={onCancel}>Cancel</button><button type="submit" className="primary-button">Record expense</button></div></form>;
}
function AttendanceForm({residents,onSubmit,onCancel}:{residents:Resident[];onSubmit:(form:HTMLFormElement)=>void;onCancel:()=>void}) {
  const active=residents.filter(r=>r.status==="Active");
  return <form className="form" onSubmit={e=>{e.preventDefault();onSubmit(e.currentTarget)}}><div className="form-grid"><label>Resident<select name="resident_id" required>{active.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label><label>Date<input name="date" type="date" defaultValue={new Date().toISOString().slice(0,10)} required/></label><label>Status<select name="status"><option>Present</option><option>Absent</option><option>On leave</option></select></label><label>Note<input name="note" placeholder="Optional note"/></label></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={onCancel}>Cancel</button><button type="submit" className="primary-button">Save attendance</button></div></form>;
}
function LeaveForm({residents,onSubmit,onCancel}:{residents:Resident[];onSubmit:(form:HTMLFormElement)=>void;onCancel:()=>void}) {
  const active=residents.filter(r=>r.status==="Active");
  const today=new Date().toISOString().slice(0,10);
  return <form className="form" onSubmit={e=>{e.preventDefault();onSubmit(e.currentTarget)}}><div className="form-grid"><label className="full">Resident<select name="resident_id" required>{active.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label><label>From<input name="from_date" type="date" min={today} defaultValue={today} required/></label><label>To<input name="to_date" type="date" min={today} defaultValue={today} required/></label><label className="full">Reason<input name="reason" required/></label></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={onCancel}>Cancel</button><button type="submit" className="primary-button">Submit request</button></div></form>;
}
function VisitorForm({residents,onSubmit,onCancel}:{residents:Resident[];onSubmit:(form:HTMLFormElement)=>void;onCancel:()=>void}) {
  return <form className="form" onSubmit={e=>{e.preventDefault();onSubmit(e.currentTarget)}}><div className="form-grid"><label>Visitor name<input name="visitor_name" required/></label><label>Visiting resident<select name="resident_name" required>{residents.filter(r=>r.status==="Active").map(r=><option key={r.id}>{r.name}</option>)}</select></label><label>Phone<input name="phone" type="tel"/></label><label>Purpose<input name="purpose"/></label></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={onCancel}>Cancel</button><button type="submit" className="primary-button">Register entry</button></div></form>;
}
function AnnouncementForm({onSubmit,onCancel}:{onSubmit:(form:HTMLFormElement)=>void;onCancel:()=>void}) {
  return <form className="form" onSubmit={e=>{e.preventDefault();onSubmit(e.currentTarget)}}><div className="form-grid"><label className="full">Title<input name="title" required/></label><label>Audience<select name="audience"><option>All residents</option><option>Green Valley Hostel</option><option>Sunrise PG</option><option>Campus Corner</option></select></label><label className="full">Message<textarea name="message" rows={4} required/></label></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={onCancel}>Cancel</button><button type="submit" className="primary-button">Publish</button></div></form>;
}
function parseCsv(text:string) {
  const rows:string[][]=[];
  let row:string[]=[];let cell="";let quoted=false;
  for(let i=0;i<text.length;i++){
    const char=text[i];
    if(char==='"'&&quoted&&text[i+1]==='"'){cell+='"';i++;}
    else if(char==='"') quoted=!quoted;
    else if(char===","&&!quoted){row.push(cell.trim());cell="";}
    else if((char==="\n"||char==="\r")&&!quoted){
      if(char==="\r"&&text[i+1]==="\n")i++;
      row.push(cell.trim());cell="";
      if(row.some(value=>value!==""))rows.push(row);
      row=[];
    } else cell+=char;
  }
  row.push(cell.trim());
  if(row.some(value=>value!==""))rows.push(row);
  return rows;
}
function ResidentImport({onCancel,onImported}:{onCancel:()=>void;onImported:(count:number)=>void}) {
  const [rows,setRows]=useState<Record<string,string>[]>([]);
  const [errors,setErrors]=useState<{row:number;message:string}[]>([]);
  const [valid,setValid]=useState<number|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [selectedFile,setSelectedFile]=useState<File|null>(null);
  const [recordCount,setRecordCount]=useState(0);
  const [background,setBackground]=useState(false);
  const [notificationEmail,setNotificationEmail]=useState("");
  const [jobId,setJobId]=useState("");
  const [jobMessage,setJobMessage]=useState("");

  useEffect(()=>{
    if(!jobId)return;
    let active=true;
    let timer:ReturnType<typeof setTimeout>;
    const poll=async()=>{
      try{
        const response=await fetch(`/api/import?jobId=${encodeURIComponent(jobId)}`,{cache:"no-store"});
        const result=await response.json();
        if(!response.ok)throw new Error(result.error||"Could not check import status");
        if(!active)return;
        if(result.status==="completed"){
          onImported(result.imported);
          return;
        }
        if(result.status==="failed"){
          setError(result.failure_message||"Background import failed. Check your email for details.");
          setBusy(false);
          setJobId("");
          return;
        }
        setJobMessage(result.total?`Processing ${result.imported} of ${result.total} records`:`Import ${result.status}…`);
      }catch(cause){
        if(!active)return;
        setJobMessage(cause instanceof Error?cause.message:"Checking import status…");
      }
      if(active)timer=setTimeout(()=>void poll(),2000);
    };
    timer=setTimeout(()=>void poll(),1500);
    return ()=>{active=false;clearTimeout(timer)};
  },[jobId,onImported]);

  async function preview(file:File) {
    setError("");setValid(null);setRows([]);setErrors([]);
    setSelectedFile(file);setRecordCount(0);setBackground(false);setJobId("");setJobMessage("");setBusy(false);
    if(file.size===0){setError("Choose a non-empty CSV file");return;}
    if(file.size>MAX_IMPORT_FILE_BYTES){setError("Background imports are limited to 8 MiB per file");return;}
    if(file.size>=LARGE_IMPORT_FILE_BYTES){setBackground(true);return;}
    try {
      const raw=parseCsv(await file.text());
      const headers=raw.shift()?.map(value=>value.toLowerCase().replaceAll(" ","_"))||[];
      const required=["name","phone","property"];
      const missing=required.filter(header=>!headers.includes(header));
      if(missing.length){setError(`Missing required CSV columns: ${missing.join(", ")}`);return;}
      const mapped=raw.map(values=>Object.fromEntries(headers.map((header,index)=>[header,values[index]||""])));
      if(mapped.length>MAX_IMPORT_RECORDS){setError(`Imports are limited to ${MAX_IMPORT_RECORDS.toLocaleString()} records`);return;}
      setRecordCount(mapped.length);
      if(shouldQueueImport(file.size,mapped.length)){setBackground(true);setValid(mapped.length);return;}
      const response=await fetch("/api/import",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({rows:mapped})});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||"Could not validate file");
      setRows(mapped);setValid(result.valid);setErrors(result.errors);
    }catch(cause){setError(cause instanceof Error?cause.message:"Could not read CSV file");}
  }
  async function importValid() {
    setBusy(true);setError("");
    try{
      if(background){
        if(!selectedFile)throw new Error("Choose a CSV file first");
        const form=new FormData();
        form.set("file",selectedFile);
        form.set("recordCount",String(recordCount));
        form.set("notificationEmail",notificationEmail.trim());
        const response=await fetch("/api/import",{method:"POST",body:form});
        const result=await response.json();
        if(!response.ok)throw new Error(result.error||"Could not queue resident import");
        setJobId(result.jobId);
        setJobMessage("Import queued; you can leave this window open or close it. We’ll email you when it finishes.");
        return;
      }
      const response=await fetch("/api/import",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({rows,commit:true})});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||"Could not import residents");
      onImported(result.imported);
    }catch(cause){setError(cause instanceof Error?cause.message:"Import failed");setBusy(false);}
  }
  return <div className="form"><p className="import-instructions">CSV columns: <code>name, phone, property</code>; optional: <code>email, room, balance</code>. Phone numbers must be unique. Imports are added as pending residents.</p><label className="upload-field">Choose CSV file<input type="file" accept=".csv,text/csv" onChange={e=>{const file=e.target.files?.[0];if(file)void preview(file)}}/></label>{background&&<><div className="import-summary"><strong>{recordCount?`${recordCount.toLocaleString()} records detected`:`Large CSV selected`}</strong><span>It will be validated and imported in the background.</span></div><label>Email for completion notice<input type="email" value={notificationEmail} onChange={e=>setNotificationEmail(e.target.value)} required/></label></>}{valid!==null&&!background&&<div className="import-summary"><strong>{valid} rows ready to import</strong><span>{errors.length} invalid rows will be skipped</span>{errors.slice(0,5).map(issue=><small key={`${issue.row}-${issue.message}`}>Row {issue.row}: {issue.message}</small>)}</div>}{jobMessage&&<p role="status">{jobMessage}</p>}{error&&<p className="form-error">{error}</p>}<div className="modal-actions"><button type="button" className="secondary-button" onClick={onCancel}>Cancel</button><button type="button" className="primary-button" disabled={busy||(background?(!selectedFile||!notificationEmail.trim()):(!valid))} onClick={importValid}>{busy?jobId?"Processing…":"Importing…":background?"Queue background import":`Import ${valid??0} residents`}</button></div></div>;
}
