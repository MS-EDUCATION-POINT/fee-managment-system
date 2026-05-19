// Firebase is assumed to be initialised via index.html -> firebase-config.js
let db = window.db;

// Make sure db is loaded properly
if (!db) {
    console.error("Firebase not initialized! Check config.");
}

// Global Variables
let currentTab = 'dashboard';
let studentsRef = db ? db.collection('students') : null;
let historyRef = db ? db.collection('fee_records') : null;
let storageRef = (db && firebase.storage) ? firebase.storage().ref() : null;

// --- Authentication --- //
function checkPassword() {
    const pw = document.getElementById('adminPassword').value;
    if (pw === "Prabhat#1") {
        document.getElementById('loginOverlay').style.display = 'none';
        document.getElementById('mainDashboard').style.display = 'flex';
        initializeApp();
    } else {
        document.getElementById('loginError').style.display = 'block';
    }
}

function logout() {
    document.getElementById('loginOverlay').style.display = 'flex';
    document.getElementById('mainDashboard').style.display = 'none';
    document.getElementById('adminPassword').value = '';
    document.getElementById('loginError').style.display = 'none';
}

// --- Navigation --- //
window.switchTab = function (tabId) {
    // Update nav links
    document.querySelectorAll('.nav-links li').forEach(li => li.classList.remove('active'));
    document.querySelector(`.nav-links li[onclick="switchTab('${tabId}')"]`).classList.add('active');

    // Update content
    document.querySelectorAll('.tab-content').forEach(content => content.style.display = 'none');
    document.getElementById(`${tabId}Tab`).style.display = 'block';

    // Update Title
    const titles = {
        'dashboard': 'Dashboard Overview',
        'students': 'Student Fee Records',
        'history': 'Full Payment History'
    };
    document.getElementById('pageTitle').innerText = titles[tabId];

    currentTab = tabId;
}

// --- Initialization --- //
function initializeApp() {
    if (!db) return;
    applyMonthlyFeesAutomatically().then(() => {
        loadDashboardStats();
        loadRecentPayments();
        loadStudents();
        loadAllHistory();
    });
}

async function applyMonthlyFeesAutomatically() {
    const now = new Date();
    const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    try {
        const snapshot = await studentsRef.get();
        if (snapshot.empty) return;

        let updates = [];

        snapshot.forEach(doc => {
            const data = doc.data();
            const lastMonthAssigned = data.lastFeeAppliedMonth;
            let newDues = data.dues || 0;
            const monthlyFee = data.monthlyFee || 0;
            let shouldUpdate = false;

            if (!lastMonthAssigned) {
                newDues += monthlyFee;
                shouldUpdate = true;
            } else if (lastMonthAssigned !== currentMonthStr) {
                const [lastYear, lastMonth] = lastMonthAssigned.split('-').map(Number);
                const currentYear = now.getFullYear();
                const currentMonth = now.getMonth() + 1;
                let monthsDiff = (currentYear - lastYear) * 12 + (currentMonth - lastMonth);
                
                if (monthsDiff > 0) {
                     newDues += monthlyFee * monthsDiff;
                     shouldUpdate = true;
                }
            }

            if (shouldUpdate) {
                updates.push(studentsRef.doc(doc.id).update({
                    dues: newDues,
                    lastFeeAppliedMonth: currentMonthStr,
                    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                }));
            }
        });

        if (updates.length > 0) {
            await Promise.all(updates);
            console.log(`Applied monthly fees for ${updates.length} students.`);
        }
    } catch (e) {
        console.error('Failed to run automatic monthly fee updates', e);
    }
}

// --- Modal Handling --- //
window.closeModal = function (modalId) {
    document.getElementById(modalId).style.display = 'none';
}

window.openAddStudentModal = function () {
    document.getElementById('addStudentForm').reset();
    document.getElementById('editStudentId').value = '';
    document.getElementById('addStudentModal').style.display = 'flex';
}

window.openEditStudentProfile = function(id, name, phone, course, monthlyFee, dues) {
    document.getElementById('addStudentForm').reset();
    document.getElementById('editStudentId').value = id;
    document.getElementById('s_name').value = name;
    document.getElementById('s_phone').value = phone || '';
    document.getElementById('s_course').value = course || '';
    document.getElementById('s_monthly_fee').value = monthlyFee || 0;
    document.getElementById('s_dues').value = dues || 0;
    document.getElementById('addStudentModal').style.display = 'flex';
}

// --- Dashboard Logic --- //
            function loadDashboardStats() {
                studentsRef.onSnapshot(snapshot => {
                    let totalSt = 0;
                    let withDues = 0;
                    let totalDuesAmount = 0;

                    snapshot.forEach(doc => {
                        totalSt++;
                        const data = doc.data();
                        const dues = parseFloat(data.dues) || 0;
                        if (dues > 0) {
                            withDues++;
                            totalDuesAmount += dues;
                        }
                    });

                    document.getElementById('totalStudentsStat').innerText = totalSt;
                    document.getElementById('studentsWithDuesStat').innerText = withDues;
                    document.getElementById('totalDuesStat').innerText = '₹ ' + totalDuesAmount.toLocaleString();
                });
            }

            function loadRecentPayments() {
                historyRef.orderBy('timestamp', 'desc').limit(5).onSnapshot(snapshot => {
                    const tbody = document.getElementById('recentPaymentsBody');
                    tbody.innerHTML = '';

                    if (snapshot.empty) {
                        tbody.innerHTML = '<tr><td colspan="4" class="text-center">No recent payments.</td></tr>';
                        return;
                    }

                    snapshot.forEach(doc => {
                        const data = doc.data();
                        const dateStr = data.timestamp ? data.timestamp.toDate().toLocaleDateString() : new Date().toLocaleDateString();

                        tbody.innerHTML += `
                <tr>
                    <td>${dateStr}</td>
                    <td><strong>${data.studentName}</strong></td>
                    <td class="dues-clear">+ ₹${data.amountPaid}</td>
                    <td>${data.monthPaidFor}</td>
                </tr>
            `;
                    });
                });
            }

            // --- Students Logic --- //
            window.saveStudent = async function (e) {
                e.preventDefault();

                const id = document.getElementById('editStudentId').value;
                const name = document.getElementById('s_name').value;
                const phone = document.getElementById('s_phone').value;
                const course = document.getElementById('s_course').value;
                const monthlyFee = parseFloat(document.getElementById('s_monthly_fee').value) || 0;
                const initialDues = parseFloat(document.getElementById('s_dues').value) || 0;

                const now = new Date();
                const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

                const studentData = {
                    name, phone, course, monthlyFee,
                    dues: initialDues,
                    lastFeeAppliedMonth: currentMonthStr,
                    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                };

                try {
                    if (id) {
                        delete studentData.lastFeeAppliedMonth; // don't overwrite existing
                        await studentsRef.doc(id).update(studentData);
                    } else {
                        studentData.createdAt = firebase.firestore.FieldValue.serverTimestamp();
                        await studentsRef.add(studentData);
                    }
                    closeModal('addStudentModal');
                } catch (error) {
                    console.error("Error saving student:", error);
                    alert("Failed to save student.");
                }
            }

            function loadStudents() {
                studentsRef.orderBy('name').onSnapshot(snapshot => {
                    window.allStudentsContext = []; // store for filtering
                    snapshot.forEach(doc => {
                        window.allStudentsContext.push({ id: doc.id, ...doc.data() });
                    });
                    renderStudentsTable(window.allStudentsContext);
                });
            }

            function renderStudentsTable(studentsArray) {
                const tbody = document.getElementById('studentsBody');
                tbody.innerHTML = '';

                if (studentsArray.length === 0) {
                    tbody.innerHTML = '<tr><td colspan="6" class="text-center">No students found.</td></tr>';
                    return;
                }

                studentsArray.forEach(student => {
                    const duesClass = student.dues > 0 ? 'dues-text dues-high' : 'dues-text dues-clear';
                    const duesDisplay = student.dues > 0 ? `₹${student.dues}` : 'Clear';

                    let notifyHtml = '';
                    if (student.dues > 0) {
                        const waMsg = encodeURIComponent(`Hello ${student.name}, this is a gentle reminder from MS Education Point. Your pending fee dues are ₹${student.dues}. Please clear them soon.`);
                        const waLink = `https://wa.me/91${student.phone || ''}?text=${waMsg}`;

                        notifyHtml = `
                <a href="${waLink}" target="_blank" class="btn btn-sm btn-whatsapp" title="WhatsApp Reminder"><i class="fa-brands fa-whatsapp"></i></a>
            `;
                    }

                    tbody.innerHTML += `
            <tr>
                <td><strong>${student.name}</strong></td>
                <td>${student.phone || 'N/A'}</td>
                <td>${student.course}</td>
                <td>₹${student.monthlyFee}/mo</td>
                <td class="${duesClass}">${duesDisplay}</td>
                <td>
                    ${notifyHtml}
                    <button class="btn btn-sm btn-success" onclick="openRecordPayment('${student.id}', '${student.name.replace(/'/g, "\\'")}', ${student.dues})"><i class="fa-solid fa-plus"></i> Pay</button>
                    <button class="btn btn-sm btn-outline" onclick="openEditStudentProfile('${student.id}', '${student.name.replace(/'/g, "\\'")}', '${(student.phone || '').replace(/'/g, "\\'")}', '${(student.course || '').replace(/'/g, "\\'")}', ${student.monthlyFee || 0}, ${student.dues || 0})"><i class="fa-solid fa-user-pen"></i> Edit Profile</button>
                    <button class="btn btn-sm btn-outline" onclick="openEditDues('${student.id}', '${student.name.replace(/'/g, "\\'")}', ${student.dues})"><i class="fa-solid fa-pen"></i> Edit Dues</button>
                    <button class="btn btn-sm btn-danger" onclick="deleteStudent('${student.id}', '${student.name.replace(/'/g, "\\'")}')" title="Remove Student"><i class="fa-solid fa-trash"></i></button>
                </td>
            </tr>
        `;
                });
            }

            window.deleteStudent = async function (studentId, name) {
                if (!confirm(`Are you sure you want to completely remove ${name} from the active student list? This will NOT delete their past payment history, but you won't be able to manage their dues anymore.`)) return;

                try {
                    await studentsRef.doc(studentId).delete();
                } catch (err) {
                    console.error("Error deleting student:", err);
                    alert("Action failed. Check console or your Firebase permissions/rules.");
                }
            }

            window.filterStudents = function () {
                const term = document.getElementById('studentSearch').value.toLowerCase();
                if (!window.allStudentsContext) return;

                const filtered = window.allStudentsContext.filter(s =>
                    s.name.toLowerCase().includes(term) ||
                    (s.phone && s.phone.includes(term))
                );
                renderStudentsTable(filtered);
            }

            // --- Payment Handing --- //
            window.openRecordPayment = function (studentId, name, currentDues) {
                document.getElementById('recordPaymentForm').reset();
                document.getElementById('p_studentId').value = studentId;
                document.getElementById('p_studentName').value = name;
                document.getElementById('p_currentDues').value = currentDues;

                // Auto calculate new dues as they type amount
                document.getElementById('p_amount').oninput = function () {
                    const paid = parseFloat(this.value) || 0;
                    // Logic: Usually they are paying their dues. So New Dues = Current Dues - Amount Paid.
                    // Wait, normally monthly fee applies. So admin just edits new dues based on what they're paying for.
                    // Let's just make it Current Dues - Amount. If it's negative, it means they paid advance or clear.
                    let newCalc = parseFloat(currentDues) - paid;
                    if (newCalc < 0) newCalc = 0; // simplistic
                    document.getElementById('p_newDues').value = newCalc;
                };

                // Add current month name as default
                const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
                const d = new Date();
                document.getElementById('p_month').value = monthNames[d.getMonth()] + " " + d.getFullYear();

                document.getElementById('recordPaymentModal').style.display = 'flex';
            }

            window.submitPayment = async function (e) {
                e.preventDefault();
                const studentId = document.getElementById('p_studentId').value;
                const studentName = document.getElementById('p_studentName').value;
                const amountPaid = parseFloat(document.getElementById('p_amount').value) || 0;
                const monthPaidFor = document.getElementById('p_month').value;
                const newDues = parseFloat(document.getElementById('p_newDues').value) || 0;
                const notes = document.getElementById('p_notes').value;

                try {
                    // 1. Log Payment Record
                    await historyRef.add({
                        studentId,
                        studentName,
                        amountPaid,
                        monthPaidFor,
                        notes,
                        timestamp: firebase.firestore.FieldValue.serverTimestamp()
                    });

                    // 2. Update Student Dues
                    await studentsRef.doc(studentId).update({
                        dues: newDues,
                        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                    });

                    closeModal('recordPaymentModal');
                } catch (error) {
                    console.error("Error recording payment:", error);
                    alert("Action failed.");
                }
            }

            // --- Direct Edit Dues --- //
            window.openEditDues = function (studentId, name, currentDues) {
                document.getElementById('d_studentId').value = studentId;
                document.getElementById('d_studentName').value = name;
                document.getElementById('d_newDuesAmount').value = currentDues;

                document.getElementById('editDuesModal').style.display = 'flex';
            }

            window.saveDirectDues = async function (e) {
                e.preventDefault();
                const studentId = document.getElementById('d_studentId').value;
                const newDues = parseFloat(document.getElementById('d_newDuesAmount').value) || 0;

                try {
                    await studentsRef.doc(studentId).update({
                        dues: newDues,
                        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                    });
                    closeModal('editDuesModal');
                } catch (err) {
                    console.error(err);
                    alert("Failed to update dues.");
                }
            }

            // --- History Logic --- //
            function loadAllHistory() {
                historyRef.orderBy('timestamp', 'desc').onSnapshot(snapshot => {
                    window.allHistoryContext = [];
                    snapshot.forEach(doc => {
                        window.allHistoryContext.push({ id: doc.id, ...doc.data() });
                    });
                    renderHistoryTable(window.allHistoryContext);
                });
            }

            function renderHistoryTable(historyArray) {
                const tbody = document.getElementById('historyBody');
                tbody.innerHTML = '';

                if (historyArray.length === 0) {
                    tbody.innerHTML = '<tr><td colspan="6" class="text-center">No payment history found.</td></tr>';
                    return;
                }

                // We need the student's phone to send the receipt via WhatsApp
                // But historyRef doesn't store the phone number right now. 
                // We can fetch it on the fly, or do a quick map. For simplicity, we'll fetch it on click if needed or pass null. 
                // Wait, let's just pass null for now, and the `sendReceipt` function will fetch the phone number if not provided.

                historyArray.forEach(record => {
                    const dateStr = record.timestamp ? record.timestamp.toDate().toLocaleString() : new Date().toLocaleString();

                    const safeName = record.studentName.replace(/'/g, "\\'");
                    const safeNotes = record.notes ? record.notes.replace(/'/g, "\\'") : '';
                    const safeDate = record.timestamp ? record.timestamp.toDate().toLocaleDateString() : new Date().toLocaleDateString();

                    let safePhone = null; // We'll let `sendReceipt` handle missing phone. We could also join collections but that's overkill.


                    tbody.innerHTML += `
            <tr>
                <td>${dateStr}</td>
                <td><strong>${record.studentName}</strong></td>
                <td class="dues-clear">+ ₹${record.amountPaid}</td>
                <td>${record.monthPaidFor}</td>
                <td><small>${record.notes || '-'}</small></td>
                <td>
                    <button class="btn btn-sm btn-whatsapp" onclick="sendReceipt(this, '${record.id}', '${safeName}', '${safePhone}', ${record.amountPaid}, '${record.monthPaidFor}', '${safeDate}')" title="Send via WhatsApp"><i class="fa-brands fa-whatsapp"></i> Send</button>
                    <button class="btn btn-sm btn-primary" onclick="generatePDF(this, '${record.id}', '${safeName}', ${record.amountPaid}, '${record.monthPaidFor}', '${safeDate}')"><i class="fa-solid fa-file-pdf"></i> Receipt</button>
                    <button class="btn btn-sm btn-danger" onclick="deleteHistoryRecord('${record.id}', '${safeName}', ${record.amountPaid})"><i class="fa-solid fa-trash"></i> Void</button>
                </td>
            </tr>
        `;
                });
            }

            // --- PDF Generate & Sending Logic --- //

            // Helper to fill the hidden HTML template
            async function prepareReceiptHTML(receiptId, studentName, amountPaid, monthPaid, datePaid) {
                const querySnapshot = await studentsRef.where('name', '==', studentName).get();
                let remainingDues = 0;
                let fetchedPhone = null;
                if (!querySnapshot.empty) {
                    remainingDues = querySnapshot.docs[0].data().dues || 0;
                    fetchedPhone = querySnapshot.docs[0].data().phone || null;
                }

                document.getElementById('r_id').innerText = receiptId.substring(0, 8).toUpperCase();
                document.getElementById('r_date').innerText = datePaid;
                document.getElementById('r_name').innerText = studentName;
                document.getElementById('r_month').innerText = monthPaid;
                document.getElementById('r_amount').innerText = parseFloat(amountPaid).toFixed(2);
                document.getElementById('r_total').innerText = parseFloat(amountPaid).toFixed(2);
                document.getElementById('r_dues').innerText = remainingDues;

                return fetchedPhone;
            }

            window.sendReceipt = async function (btn, receiptId, studentName, phone, amountPaid, monthPaid, datePaid) {
                // Provide user feedback
                const originalText = btn.innerHTML;
                btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Preparing...';
                btn.disabled = true;

                try {
                    // Fetch phone number from student record if not provided directly
                    const querySnapshot = await studentsRef.where('name', '==', studentName).get();
                    let fetchedPhone = null;
                    if (!querySnapshot.empty) {
                        fetchedPhone = querySnapshot.docs[0].data().phone || null;
                    }

                    if (!phone || phone === 'undefined' || phone === 'null' || phone.trim() === '') {
                        phone = fetchedPhone;
                    }

                    // Generate the shareable link.
                    // Assuming the app is hosted on the same domain (e.g. Vercel)
                    let baseUrl = window.location.origin;
                    // If testing locally using file://, we might want to hardcode the deployment URL or just use the relative URL. 
                    // We'll use window.location.pathname to get the path without the current filename and append receipt.html
                    let path = window.location.pathname.substring(0, window.location.pathname.lastIndexOf('/'));
                    const receiptLink = `${baseUrl}${path}/receipt.html?id=${receiptId}`;

                    // Prepare the WhatsApp message with the link
                    const msg = `Hello ${studentName}, your fee payment of Rs. ${amountPaid} for the month of ${monthPaid} has been received. You can view and download your official fee receipt here: ${receiptLink}`;

                    if (phone && phone !== 'undefined' && phone !== 'null' && phone.trim() !== '') {
                        const waLink = `https://wa.me/91${phone}?text=${encodeURIComponent(msg)}`;
                        window.open(waLink, '_blank');
                    } else {
                        alert("No phone number found for this student.\nMake sure to send them this link manually:\n\n" + receiptLink);
                        navigator.clipboard.writeText(msg);
                    }

                } catch (error) {
                    console.error("Error sending receipt:", error);
                    alert("Failed to prepare receipt link.");
                } finally {
                    btn.innerHTML = originalText;
                    btn.disabled = false;
                }
            }

            window.generatePDF = async function (btn, receiptId, studentName, amountPaid, monthPaid, datePaid) {
                const originalText = btn.innerHTML;
                btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Generating...';
                btn.disabled = true;

                try {
                    await prepareReceiptHTML(receiptId, studentName, amountPaid, monthPaid, datePaid);

                    const element = document.getElementById('receiptTemplate');
                    element.style.display = 'block';

                    const opt = {
                        margin: 0.5,
                        filename: `Receipt_${studentName}_${monthPaid}.pdf`,
                        image: { type: 'jpeg', quality: 0.98 },
                        html2canvas: { scale: 2, useCORS: true },
                        jsPDF: { unit: 'in', format: 'a4', orientation: 'portrait' }
                    };

                    await html2pdf().set(opt).from(element).save();
                    element.style.display = 'none';

                } catch (error) {
                    console.error("Error generating PDF:", error);
                    alert("Failed to generate PDF receipt.");
                    document.getElementById('receiptTemplate').style.display = 'none';
                } finally {
                    btn.innerHTML = originalText;
                    btn.disabled = false;
                }
            }

            // Helper function to convert base64 to Blob
            function dataURItoBlob(dataURI) {
                const byteString = atob(dataURI.split(',')[1]);
                const mimeString = dataURI.split(',')[0].split(':')[1].split(';')[0];
                const ab = new ArrayBuffer(byteString.length);
                const ia = new Uint8Array(ab);
                for (let i = 0; i < byteString.length; i++) {
                    ia[i] = byteString.charCodeAt(i);
                }
                return new Blob([ab], { type: mimeString });
            }

            window.deleteHistoryRecord = async function (recordId, name, amount) {
                if (!confirm(`Are you sure you want to void this payment of ₹${amount} for ${name}? This will NOT automatically adjust their current dues.`)) return;

                try {
                    await historyRef.doc(recordId).delete();
                } catch (err) {
                    console.error(err);
                    alert("Error voiding record.");
                }
            }

            window.filterHistory = function () {
                const term = document.getElementById('historySearch').value.toLowerCase();
                if (!window.allHistoryContext) return;

                const filtered = window.allHistoryContext.filter(mem =>
                    mem.studentName.toLowerCase().includes(term) ||
                    (mem.notes && mem.notes.toLowerCase().includes(term))
                );
                renderHistoryTable(filtered);
            }
