
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
    Users,
    IndianRupee,
    MessageCircle,
    CheckCircle2,
    Clock3,
    Plus,
    RefreshCw,
    Download,
    Music2
} from 'lucide-react';

import './style.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000';

const money = n =>
    '₹' + Number(n || 0).toLocaleString('en-IN', {
        maximumFractionDigits: 2
    });

function App() {

    const [month, setMonth] = useState(
        new Date().toISOString().slice(0, 7)
    );

    const [students, setStudents] = useState([]);
    const [bills, setBills] = useState([]);
    const [summary, setSummary] = useState({});

    const [tab, setTab] = useState('overview');
    const [showAdd, setShowAdd] = useState(false);
    const [editingStudent, setEditingStudent] = useState(null);

    const [classes, setClasses] = useState({});

    const [form, setForm] = useState({
        name: '',
        parent_name: '',
        whatsapp: '',
        fee_per_class: '',
        batch: ''
    });

    const [error, setError] = useState('');

    // --------------------------------
    // API REQUEST
    // --------------------------------

    const req = async (path, opts = {}) => {

        let r = await fetch(API + path, opts);

        let d = await r.json();

        if (!r.ok) {
            throw Error(d.detail || 'Request failed');
        }

        return d;
    };

    // --------------------------------
    // LOAD DATA
    // --------------------------------

    const load = async () => {

        try {

            let [s, b, m] = await Promise.all([

                req('/api/students'),

                req('/api/bills?month=' + month),

                req('/api/summary?month=' + month)

            ]);

            setStudents(s);
            setBills(b);
            setSummary(m);

            setError('');

        } catch (e) {

            setError(e.message);

        }
    };

    useEffect(() => {
        load();
    }, [month]);

    // --------------------------------
    // ADD STUDENT
    // --------------------------------

    const createStudent = async e => {
        e.preventDefault();
    
        try {
            const payload = {
                ...form,
                fee_per_class: Number(form.fee_per_class)
            };
    
            if (editingStudent) {
                // Update existing student
                await req(`/api/students/${editingStudent.id}`, {
                    method: 'PUT',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify(payload)
                });
            } else {
                // Add new student
                await req('/api/students', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify(payload)
                });
            }
    
            setForm({
                name: '',
                parent_name: '',
                whatsapp: '',
                fee_per_class: '',
                batch: ''
            });
    
            setEditingStudent(null);
            setShowAdd(false);
    
            load();
    
        } catch (e) {
            setError(e.message);
        }
    };

    // --------------------------------
// EDIT STUDENT
// --------------------------------

const editStudent = s => {

    setEditingStudent(s);

    setForm({
        name: s.name || '',
        parent_name: s.parent_name || '',
        whatsapp: s.whatsapp || '',
        fee_per_class: s.fee_per_class || '',
        batch: s.batch || ''
    });

    setShowAdd(true);

    setError('');

};

// --------------------------------
// DELETE / DEACTIVATE STUDENT
// --------------------------------

const deleteStudent = async s => {

    const confirmed = window.confirm(
        `Are you sure you want to deactivate ${s.name}?`
    );

    if (!confirmed) return;

    try {

        await req(`/api/students/${s.id}`, {
            method: 'DELETE'
        });

        if (editingStudent?.id === s.id) {
            setEditingStudent(null);
            setShowAdd(false);
        }

        load();

    } catch (e) {

        setError(e.message);

    }

};

    // --------------------------------
    // GENERATE MONTHLY BILL
    // --------------------------------

    const generate = async s => {

        try {

            await req('/api/bills/generate', {

                method: 'POST',

                headers: {
                    'Content-Type': 'application/json'
                },

                body: JSON.stringify({

                    student_id: s.id,

                    month,

                    classes_taken: Number(classes[s.id] ?? 0)

                })

            });

            load();

        } catch (e) {

            setError(e.message);

        }
    };

    // --------------------------------
    // WHATSAPP CLICK-TO-CHAT
    // --------------------------------

    const remind = b => {

        let phone = String(b.whatsapp || '').replace(/\D/g, '');

        // Add India country code if missing
        if (phone.length === 10) {

            phone = '91' + phone;

        }

        // Validate phone number
        if (!phone || phone.length < 10) {

            setError(
                `Invalid WhatsApp number for ${b.student_name}`
            );

            return;

        }

        const message = `Hi ${b.parent_name || 'Parent'}!

This is a friendly reminder regarding ${b.student_name}'s dance class fees for ${b.month}.

Classes attended: ${b.classes_taken}

Fee per class: ${money(b.rate)}

Total fee: ${money(b.amount)}

Kindly complete the payment and share the payment screenshot once completed.

Thank you!
Lakinya School of Dance`;

        const url =
            `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;

        window.open(url, '_blank', 'noopener,noreferrer');

    };

    // --------------------------------
    // UPDATE PAYMENT STATUS
    // --------------------------------

    const status = async (b, v) => {

        try {

            await req(`/api/bills/${b.id}/status`, {

                method: 'PATCH',

                headers: {
                    'Content-Type': 'application/json'
                },

                body: JSON.stringify({

                    status: v

                })

            });

            load();

        } catch (e) {

            setError(e.message);

        }
    };

    // --------------------------------
    // CSV EXPORT
    // --------------------------------

    const csv = () => {

        let rows = [

            [
                'Student',
                'Parent',
                'WhatsApp',
                'Month',
                'Classes',
                'Rate',
                'Amount',
                'Status'
            ],

            ...bills.map(b => [

                b.student_name,
                b.parent_name,
                b.whatsapp,
                b.month,
                b.classes_taken,
                b.rate,
                b.amount,
                b.status

            ])

        ];

        let a = document.createElement('a');

        a.href = URL.createObjectURL(

            new Blob(

                [
                    rows.map(r =>

                        r.map(x =>

                            '"' +
                            String(x ?? '').replaceAll('"', '""') +
                            '"'

                        ).join(',')

                    ).join('\n')

                ],

                { type: 'text/csv;charset=utf-8;' }

            )

        );

        a.download = `fees-${month}.csv`;

        a.click();

        URL.revokeObjectURL(a.href);

    };

    const active = students.filter(s => s.active);

    // --------------------------------
    // MAIN UI
    // --------------------------------

    return (

        <div className="shell">

            <aside>

                <div className="brand">

                    <div className="brandicon">
                        <Music2 />
                    </div>

                    <div>
                        <b>Lakinya</b>
                        <small>FEE MANAGER</small>
                    </div>

                </div>

                <nav>

                    {[
                        ['overview', 'Overview'],
                        ['students', 'Students'],
                        ['billing', 'Monthly billing']

                    ].map(([id, label]) => (

                        <button
                            className={tab === id ? 'selected' : ''}
                            onClick={() => setTab(id)}
                            key={id}
                        >
                            {label}
                        </button>

                    ))}

                </nav>

                <div className="sidefoot">
                    Dance school admin<br />
                    Fee collection workspace
                </div>

            </aside>

            <main>

                <header>

                    <div>

                        <div className="eyebrow">
                            DANCE SCHOOL / ADMIN
                        </div>

                        <h1>
                            {
                                tab === 'overview'
                                    ? 'Overview'
                                    : tab === 'students'
                                        ? 'Student directory'
                                        : 'Monthly billing'
                            }
                        </h1>

                        <p>
                            Manage classes, payments and parent reminders.
                        </p>

                    </div>

                    <div className="month">

                        <label>REPORTING MONTH</label>

                        <input
                            type="month"
                            value={month}
                            onChange={e => setMonth(e.target.value)}
                        />

                    </div>

                </header>

                {error && (

                    <div className="error">
                        {error}
                    </div>

                )}

                {/* -------------------------------- */}
                {/* OVERVIEW */}
                {/* -------------------------------- */}

                {tab === 'overview' && (

                    <>

                        <div className="stats">

                            <Stat
                                icon={<IndianRupee />}
                                label="Total billed"
                                value={money(summary.billed)}
                            />

                            <Stat
                                icon={<CheckCircle2 />}
                                label="Collected"
                                value={money(summary.collected)}
                                green
                            />

                            <Stat
                                icon={<Clock3 />}
                                label="Outstanding"
                                value={money(summary.pending)}
                                amber
                            />

                            <Stat
                                icon={<Users />}
                                label="Students billed"
                                value={summary.students_billed || 0}
                            />

                        </div>

                        <section className="panel">

                            <div className="sectionhead">

                                <div>
                                    <h2>Collection summary</h2>
                                    <p>
                                        {month} · Payment status overview
                                    </p>
                                </div>

                                <button
                                    className="ghost"
                                    onClick={csv}
                                >
                                    <Download size={16} />
                                    Export CSV
                                </button>

                            </div>

                            <div className="progress">

                                <span
                                    style={{
                                        width: `${
                                            summary.billed
                                                ? summary.collected /
                                                  summary.billed * 100
                                                : 0
                                        }%`
                                    }}
                                />

                            </div>

                            <div className="legend">

                                <span>
                                    ● Collected {money(summary.collected)}
                                </span>

                                <span>
                                    ● Pending {money(summary.pending)}
                                </span>

                            </div>

                        </section>

                        <section className="panel">

                            <div className="sectionhead">

                                <div>
                                    <h2>Recent monthly bills</h2>
                                    <p>
                                        Student-wise billing and follow-up status
                                    </p>
                                </div>

                                <button
                                    className="ghost"
                                    onClick={load}
                                >
                                    <RefreshCw size={15} />
                                    Refresh
                                </button>

                            </div>

                            <BillTable
                                bills={bills}
                                remind={remind}
                                status={status}
                            />

                        </section>

                    </>

                )}

                {/* -------------------------------- */}
                {/* STUDENTS */}
                {/* -------------------------------- */}

                
                {tab === 'students' && (

                <section className="panel">

                    <div className="sectionhead">

                        <div>
                            <h2>Students</h2>
                            <p>
                                {active.length} active students
                            </p>
                        </div>

                        <button
                            className="primary"
                            onClick={() => {
                                setEditingStudent(null);

                                setForm({
                                    name: '',
                                    parent_name: '',
                                    whatsapp: '',
                                    fee_per_class: '',
                                    batch: ''
                                });

                                setShowAdd(!showAdd);
                            }}
                        >
                            <Plus size={16} />
                            Add student
                        </button>

                    </div>

                    {showAdd && (

                        <form
                            className="studentform"
                            onSubmit={createStudent}
                        >

                            <h3>
                                {editingStudent
                                    ? 'Update student details'
                                    : 'Add new student'}
                            </h3>

                            {[
                                ['name', 'Student name'],
                                ['parent_name', 'Parent name'],
                                ['whatsapp', 'WhatsApp number'],
                                ['fee_per_class', 'Fee per class (₹)'],
                                ['batch', 'Batch / class']

                            ].map(([k, l]) => (

                                <label key={k}>

                                    {l}

                                    <input
                                        required={
                                            k !== 'parent_name' &&
                                            k !== 'batch'
                                        }
                                        value={form[k]}
                                        onChange={e =>
                                            setForm({
                                                ...form,
                                                [k]: e.target.value
                                            })
                                        }
                                        type={
                                            k === 'fee_per_class'
                                                ? 'number'
                                                : 'text'
                                        }
                                        min={
                                            k === 'fee_per_class'
                                                ? '0.01'
                                                : undefined
                                        }
                                    />

                                </label>

                            ))}

                            <div className="actions">

                                <button
                                    className="primary"
                                    type="submit"
                                >
                                    {editingStudent
                                        ? 'Update student'
                                        : 'Save student'}
                                </button>

                                <button
                                    type="button"
                                    className="ghost"
                                    onClick={() => {
                                        setShowAdd(false);
                                        setEditingStudent(null);
                                    }}
                                >
                                    Cancel
                                </button>

                            </div>

                        </form>

                    )}

                    <div className="tablewrap">

                        <table>

                            <thead>

                                <tr>
                                    <th>STUDENT</th>
                                    <th>PARENT</th>
                                    <th>WHATSAPP</th>
                                    <th>BATCH</th>
                                    <th>FEE / CLASS</th>
                                    <th>STATUS</th>
                                    <th>ACTIONS</th>
                                </tr>

                            </thead>

                            <tbody>

                                {students.map(s => (

                                    <tr key={s.id}>

                                        <td>
                                            <b>{s.name}</b>
                                        </td>

                                        <td>
                                            {s.parent_name || '—'}
                                        </td>

                                        <td>
                                            {s.whatsapp}
                                        </td>

                                        <td>
                                            {s.batch || '—'}
                                        </td>

                                        <td>
                                            {money(s.fee_per_class)}
                                        </td>

                                        <td>

                                            <span className={
                                                s.active
                                                    ? 'pill paid'
                                                    : 'pill pending'
                                            }>
                                                {s.active
                                                    ? 'Active'
                                                    : 'Inactive'}
                                            </span>

                                        </td>

                                        <td>

                                            <div className="actions">

                                                <button
                                                    className="smallbtn"
                                                    onClick={() => editStudent(s)}
                                                >
                                                    Edit
                                                </button>

                                                {s.active && (

                                                    <button
                                                        className="smallbtn"
                                                        style={{
                                                            color: '#c0392b'
                                                        }}
                                                        onClick={() => deleteStudent(s)}
                                                    >
                                                        Delete
                                                    </button>

                                                )}

                                            </div>

                                        </td>

                                    </tr>

                                ))}

                            </tbody>

                        </table>

                    </div>

                </section>

                )}


                {/* -------------------------------- */}
                {/* MONTHLY BILLING */}
                {/* -------------------------------- */}

                {tab === 'billing' && (

                    <>

                        <section className="panel">

                            <div className="sectionhead">

                                <div>
                                    <h2>Enter classes taken</h2>
                                    <p>
                                        Set the number of classes delivered
                                        to each student for {month}.
                                    </p>
                                </div>

                                <button
                                    className="ghost"
                                    onClick={load}
                                >
                                    <RefreshCw size={15} />
                                    Refresh
                                </button>

                            </div>

                            <div className="tablewrap">

                                <table>

                                    <thead>

                                        <tr>
                                            <th>STUDENT</th>
                                            <th>RATE / CLASS</th>
                                            <th>CLASSES TAKEN</th>
                                            <th>CALCULATED FEE</th>
                                            <th></th>
                                        </tr>

                                    </thead>

                                    <tbody>

                                        {active.map(s => {

                                            const existingBill =
                                                bills.find(
                                                    b => b.student_id === s.id
                                                );

                                            const count = Number(
                                                classes[s.id] ??
                                                existingBill?.classes_taken ??
                                                0
                                            );

                                            return (

                                                <tr key={s.id}>

                                                    <td>
                                                        <b>{s.name}</b>
                                                        <small>{s.batch}</small>
                                                    </td>

                                                    <td>
                                                        {money(s.fee_per_class)}
                                                    </td>

                                                    <td>

                                                        <input
                                                            className="classinput"
                                                            type="number"
                                                            min="0"
                                                            value={
                                                                classes[s.id] ??
                                                                existingBill?.classes_taken ??
                                                                ''
                                                            }
                                                            onChange={e =>
                                                                setClasses({
                                                                    ...classes,
                                                                    [s.id]: e.target.value
                                                                })
                                                            }
                                                        />

                                                    </td>

                                                    <td>
                                                        <b>
                                                            {money(
                                                                count *
                                                                s.fee_per_class
                                                            )}
                                                        </b>
                                                    </td>

                                                    <td>

                                                        <button
                                                            className="smallbtn"
                                                            onClick={() => generate(s)}
                                                        >
                                                            Save bill
                                                        </button>

                                                    </td>

                                                </tr>

                                            );

                                        })}

                                    </tbody>

                                </table>

                            </div>

                        </section>

                        <section className="panel">

                            <div className="sectionhead">

                                <div>
                                    <h2>Generated bills</h2>
                                    <p>
                                        Send WhatsApp reminders and
                                        verify payment proof.
                                    </p>
                                </div>

                                <button
                                    className="ghost"
                                    onClick={csv}
                                >
                                    <Download size={15} />
                                    Export
                                </button>

                            </div>

                            <BillTable
                                bills={bills}
                                remind={remind}
                                status={status}
                            />

                        </section>

                    </>

                )}

                <footer>
                    Dance Fee Manager · Prototype · Keep parent payment details secure.
                </footer>

            </main>

        </div>

    );

}

// --------------------------------
// STAT CARD
// --------------------------------

function Stat({
    icon,
    label,
    value,
    green,
    amber
}) {

    return (

        <div className="stat">

            <div className="statlabel">

                <span>{icon}</span>

                {label}

            </div>

            <strong
                className={
                    green
                        ? 'green'
                        : amber
                            ? 'amber'
                            : ''
                }
            >
                {value}
            </strong>

        </div>

    );

}

// --------------------------------
// BILL TABLE
// --------------------------------

function BillTable({
    bills,
    remind,
    status
}) {

    return (

        <div className="tablewrap">

            <table>

                <thead>

                    <tr>
                        <th>STUDENT</th>
                        <th>CLASSES</th>
                        <th>AMOUNT</th>
                        <th>STATUS</th>
                        <th>REMINDERS</th>
                        <th>ACTION</th>
                    </tr>

                </thead>

                <tbody>

                    {bills.map(b => (

                        <tr key={b.id}>

                            <td>
                                <b>{b.student_name}</b>
                                <small>{b.whatsapp}</small>
                            </td>

                            <td>
                                {b.classes_taken}
                            </td>

                            <td>
                                <b>{money(b.amount)}</b>
                            </td>

                            <td>

                                <span className={'pill ' + b.status}>
                                    {b.status.replace('_', ' ')}
                                </span>

                                {b.parent_reply && (
                                    <small>
                                        Parent replied: {b.parent_reply}
                                    </small>
                                )}

                                {b.screenshot_path && (
                                    <small>
                                        Proof attached
                                    </small>
                                )}

                            </td>

                            <td>
                                {b.reminder_count}
                            </td>

                            <td>

                                <div className="actions">

                                    {b.status !== 'paid' && (

                                        <button
                                            className="smallbtn"
                                            onClick={() => remind(b)}
                                        >
                                            <MessageCircle size={14} />
                                            Remind
                                        </button>

                                    )}

                                    {b.status !== 'paid' && (

                                        <button
                                            className="paidbtn"
                                            onClick={() => status(b, 'paid')}
                                        >
                                            Mark paid
                                        </button>

                                    )}

                                </div>

                            </td>

                        </tr>

                    ))}

                </tbody>

            </table>

            {!bills.length && (

                <div className="empty">
                    No bills generated for this month yet.
                    Go to Monthly billing to enter classes.
                </div>

            )}

        </div>

    );

}

// --------------------------------
// APP ENTRY
// --------------------------------

createRoot(
    document.getElementById('root')
).render(<App />);
