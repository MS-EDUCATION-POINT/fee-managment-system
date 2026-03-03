// Initialize Firestore
let db = window.db;

if (!db) {
    console.error("Firebase not initialized! Check config.");
    document.getElementById('loadingMessage').style.display = 'none';
    document.getElementById('errorMessage').innerText = "Firebase configuration error.";
    document.getElementById('errorMessage').style.display = 'block';
} else {
    loadReceipt();
}

async function loadReceipt() {
    // Get the receipt ID from the URL query parameters
    const urlParams = new URLSearchParams(window.location.search);
    const receiptId = urlParams.get('id');

    if (!receiptId) {
        showError("No receipt ID provided in the link.");
        return;
    }

    try {
        // Fetch the payment record from Firestore
        const recordDoc = await db.collection('fee_records').doc(receiptId).get();

        if (!recordDoc.exists) {
            showError("Receipt not found. It may have been deleted.");
            return;
        }

        const recordData = recordDoc.data();
        const studentName = recordData.studentName;
        const amountPaid = parseFloat(recordData.amountPaid).toFixed(2);
        const monthPaidFor = recordData.monthPaidFor;
        const datePaid = recordData.timestamp ? recordData.timestamp.toDate().toLocaleDateString() : new Date().toLocaleDateString();

        // Fetch the student's current dues from the students collection
        let currentDues = 0;
        const studentQuery = await db.collection('students').where('name', '==', studentName).get();
        if (!studentQuery.empty) {
            currentDues = studentQuery.docs[0].data().dues || 0;
        }

        // Populate the receipt template
        document.getElementById('r_id').innerText = receiptId.substring(0, 8).toUpperCase();
        document.getElementById('r_date').innerText = datePaid;
        document.getElementById('r_name').innerText = studentName;
        document.getElementById('r_month').innerText = monthPaidFor;
        document.getElementById('r_amount').innerText = amountPaid;
        document.getElementById('r_total').innerText = amountPaid;
        document.getElementById('r_dues').innerText = currentDues;

        // Hide loading message and show the receipt + action bar
        document.getElementById('loadingMessage').style.display = 'none';
        document.getElementById('actionBar').style.display = 'flex';
        document.getElementById('receiptContent').style.display = 'block';

        // Fix logo CORS issue by optionally converting to base64 if needed
        // but since we are hosting this on the same domain, <img src="logo.jpg"> should be fine for html2pdf
        const img = document.getElementById('logoImg');
        img.onerror = function () {
            console.warn("Could not load logo image. It won't appear in the PDF.");
        };

    } catch (error) {
        console.error("Error loading receipt:", error);
        showError("Failed to load receipt details. Please try again later.");
    }
}

function showError(message) {
    document.getElementById('loadingMessage').style.display = 'none';
    const errorEl = document.getElementById('errorMessage');
    errorEl.innerText = message;
    errorEl.style.display = 'block';
}

async function downloadReceipt() {
    const btn = document.getElementById('downloadBtn');
    const originalText = btn.innerHTML;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Generating PDF...';
    btn.disabled = true;

    try {
        const studentName = document.getElementById('r_name').innerText.trim();
        const monthPaid = document.getElementById('r_month').innerText.trim();
        const element = document.getElementById('receiptContent');

        // Ensure it's visible for capture (it already is)

        const opt = {
            margin: 0.5,
            filename: `Receipt_${studentName.replace(/\s+/g, '_')}_${monthPaid}.pdf`,
            image: { type: 'jpeg', quality: 0.98 },
            html2canvas: { scale: 2, useCORS: true },
            jsPDF: { unit: 'in', format: 'a4', orientation: 'portrait' }
        };

        await html2pdf().set(opt).from(element).save();

    } catch (error) {
        console.error("Error generating PDF:", error);
        alert("Failed to download PDF.");
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
}
