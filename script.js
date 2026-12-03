const form = document.getElementById("operationForm");
const body = document.getElementById("tableBody");
const foot = document.getElementById("tableFoot");
const summary = document.getElementById("summary");
const operations = [];
const fixedHolidayMMDD = [
  "01-01", 
  "03-20", 
  "04-09", 
  "05-01", 
  "07-25", 
  "08-13", 
  "10-15", 
  "12-17"  
];
const holidayTextarea = document.getElementById("joursFeries");
holidayTextarea.value = [
  "2026-03-21", 
  "2026-03-22", 
  "2026-05-27", 
  "2026-05-28", 
  "2026-06-16", 
  "2026-08-25" 
].join("\n");


const today = new Date();
const todayISO = addDays(today.getFullYear() + "-" +
  String(today.getMonth()+1).padStart(2,"0") + "-" +
  String(today.getDate()).padStart(2,"0"), 0);
document.getElementById("operationDate").value = todayISO;
document.getElementById("valueDate").value = todayISO;
document.getElementById("dateFinPeriode").value = todayISO;

function addDays(dateString, offset) {
  const d = new Date(dateString + "T12:00:00");
  d.setDate(d.getDate() + Number(offset || 0));
  return d.getFullYear() + "-" +
    String(d.getMonth()+1).padStart(2,"0") + "-" +
    String(d.getDate()).padStart(2,"0");
}
function isBankHoliday(dateString) {
  const d = new Date(dateString + "T12:00:00");
  const mmdd = String(d.getMonth()+1).padStart(2,"0") + "-" +
               String(d.getDate()).padStart(2,"0");
  if (fixedHolidayMMDD.includes(mmdd)) return true;
  const customDates = holidayTextarea.value.split(/\s+/).map(x => x.trim()).filter(Boolean);
  return customDates.includes(dateString);
}
function isBankWorkingDay(dateString) {
  const d = new Date(dateString + "T12:00:00");
  const weekday = d.getDay(); 
  return weekday !== 0 && weekday !== 6 && !isBankHoliday(dateString);
}
function nextBankWorkingDay(dateString) {
  let d = dateString;
  for (let guard=0; guard<20 && !isBankWorkingDay(d); guard++) {
    d = addDays(d, 1);
  }
  return d;
}
function addBankWorkingDays(dateString, offset) {
  let d = addDays(dateString, Number(offset) || 0);
    const direction = Number(offset) < 0 ? -1 : 1;
    let guard = 0;

    while (!isBankWorkingDay(d) && guard++ < 20) {
        d = addDays(d, direction);
    }

    return d;
}
function updateValueDate() {
  const opDate = document.getElementById("operationDate").value;
    const type = document.getElementById("type").value;

    const offsetId = type === "deposit"
        ? "joursValeurVersement"
        : "joursValeurRetrait";

    const offset = Number(document.getElementById(offsetId).value) || 0;
    const signedOffset = type === "withdrawal"
        ? -Math.abs(offset)
        : Math.abs(offset);

    document.getElementById("valueDate").value =
        opDate ? addBankWorkingDays(opDate, signedOffset) : "";
}
function money(value) {
  return Number(value).toLocaleString("fr-TN", {
    minimumFractionDigits: 3, maximumFractionDigits: 3
  });
}
function dateFR(value) {
  if (!value) return "";
  const [y,m,d] = value.split("-");
  return `${d}/${m}/${y}`;
}
function daysBetween(a, b) {
  // Nombre de jours entre deux dates de valeur.
  const dateA = new Date(a + "T00:00:00");
  const dateB = new Date(b + "T00:00:00");
  return Math.max(0, Math.round((dateB-dateA)/(1000*60*60*24)));
}
function quarterEndsBetween(startDate, endDate) {
  if (!startDate || !endDate || startDate > endDate) return [];
  const dates = [];
  const yearStart = Number(startDate.slice(0,4));
  const yearEnd = Number(endDate.slice(0,4));
  for (let year=yearStart; year<=yearEnd; year++) {
    ["03-31","06-30","09-30","12-31"].forEach(md => {
      const date = `${year}-${md}`;
      if (date >= startDate && date <= endDate) dates.push(date);
    });
  }
  return dates;
}
function render() {
  body.innerHTML = "";
  foot.innerHTML = "";
  const rate = Number(document.getElementById("tauxInteret").value) / 100;
  const taxRate = Number(document.getElementById("tauxRetenue").value) / 100;
  const basis = Number(document.getElementById("conventionAnnee").value);
  let balance = Number(document.getElementById("soldeInitial").value) || 0;
  let totalDebit=0, totalCredit=0, totalNC=0, totalIC=0, totalTax=0, totalNet=0;

  const userOps = [...operations].sort((a,b) =>
    a.valueDate.localeCompare(b.valueDate) || a.operationDate.localeCompare(b.operationDate)
  );
  const endDate = document.getElementById("dateFinPeriode").value;
  const startDate = userOps.length ? userOps[0].valueDate : endDate;
  const quarterDates = quarterEndsBetween(startDate, endDate);

  // Mix les opérations saisies avec les capitalisations automatiques trimestrielles.
  const events = userOps.map(op => ({...op, automatic:false}));
  quarterDates.forEach(date => events.push({
    label:"Capitalisation trimestrielle automatique",
    operationDate:date, valueDate:date,
    type:"capitalization", amount:0, automatic:true
  }));
  events.sort((a,b) =>
    a.valueDate.localeCompare(b.valueDate) ||
    (a.automatic === b.automatic ? a.operationDate.localeCompare(b.operationDate) : (a.automatic ? 1 : -1))
  );

  let previousDate = events.length ? events[0].valueDate : endDate;
  let previousRow = null;
  let netInterestSinceCapitalization = 0;
  const rows = [];

  function accrue(row, fromDate, toDate) {
    if (!row || !fromDate || !toDate || toDate < fromDate) return;
    const days = daysBetween(fromDate,toDate);
    row.days += days;
    const nc = balance * days;
    const interest = nc * rate / basis;
    const tax = interest * taxRate;
    const net = interest - tax;
    row.nc += nc;
    row.interest += interest;
    row.tax += tax;
    row.net += net;
    totalNC += nc; totalIC += interest; totalTax += tax; totalNet += net;
    netInterestSinceCapitalization += net;
  }

  events.forEach((event,index) => {
    if (previousRow) accrue(previousRow, previousDate, event.valueDate);

    const debit = event.type === "withdrawal" ? event.amount : 0;
    const credit = event.type === "deposit" ? event.amount : 0;
    let cap = 0;
    if (event.automatic) {
      cap = Math.max(0, netInterestSinceCapitalization);
      netInterestSinceCapitalization = 0;
    }
    balance = balance - debit + credit + cap;
    totalDebit += debit; totalCredit += credit;

    const row = {
      label:event.label, operationDate:event.operationDate, valueDate:event.valueDate,
      debit,credit,cap,balance,days:0,nc:0,interest:0,tax:0,net:0,
      automatic:event.automatic
    };
    rows.push(row);
    previousRow = row;
    previousDate = event.valueDate;
  });

  // Les intérêts du dernier intervalle jusqu'à la date de fin choisie.
  if (previousRow && endDate && endDate >= previousDate) {
    accrue(previousRow, previousDate, endDate);
  }

  rows.forEach(row => {
    const tr=document.createElement("tr");
    if (row.automatic) tr.className="capitalization";
    tr.innerHTML=`
      <td>${escapeHTML(row.label)}</td>
      <td>${row.automatic ? "Auto." : dateFR(row.operationDate)}</td>
      <td>${dateFR(row.valueDate)}</td>
      <td>${row.debit ? money(row.debit) : "—"}</td>
      <td>${row.credit ? money(row.credit) : "—"}</td>
      <td>—</td>
      <td>${money(row.balance)}</td>
      <td>${row.days}</td>
      <td>${(rate*100).toFixed(2)}%</td>
      <td>${money(row.nc)}</td>
      <td>${money(row.interest)}</td>
      <td>${(taxRate*100).toFixed(2)}%</td>
      <td>${money(row.tax)}</td>
      <td>${money(row.net)}</td>
      <td>${row.cap ? money(row.cap) : "—"}</td>`;
    body.appendChild(tr);
  });

  const finalBalance = balance;
  foot.innerHTML = `<tr>
    <td>Total / Solde final</td><td colspan="2">—</td>
    <td>${money(totalDebit)}</td><td>${money(totalCredit)}</td>
    <td>—</td><td>${money(finalBalance)}</td><td>—</td><td>—</td>
    <td>${money(totalNC)}</td><td>${money(totalIC)}</td><td>—</td>
    <td>${money(totalTax)}</td><td>${money(totalNet)}</td><td>—</td>
  </tr>`;
  summary.innerHTML = `
    <div>Solde final : <strong>${money(finalBalance)} TND</strong></div>
    <div>Intérêts bruts calculés : <strong>${money(totalIC)} TND</strong></div>
    <div>Intérêts nets : <strong>${money(totalNet)} TND</strong></div>
    <div>Retenue totale : <strong>${money(totalTax)} TND</strong></div>`;
}
function escapeHTML(text) {
  return text.replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
}
form.addEventListener("submit", event => {
  event.preventDefault();
  const operationDate = document.getElementById("operationDate").value;
  updateValueDate();
  const valueDate = document.getElementById("valueDate").value;
  const amount = Number(document.getElementById("amount").value);
  if (!operationDate || !valueDate || amount <= 0) {
    alert("Vérifie les dates et le montant.");
    return;
  }
  const type = document.getElementById("type").value;

if (type === "deposit" && valueDate < operationDate) {
    alert("La date d'une valeur d'un versement ne doit pas être antérieure à la date d'opération.");
    return;
  }
  operations.push({
    label: document.getElementById("label").value.trim() || "Opération",
    operationDate, valueDate,
    type: document.getElementById("type").value,
    amount
  });
  form.reset();
  document.getElementById("operationDate").value = todayISO;
  document.getElementById("valueDate").value = todayISO;
  updateValueDate();
  render();
});
document.getElementById("clearBtn").addEventListener("click", () => {
  if (confirm("Effacer toutes les opérations ?")) {
    operations.length = 0;
    render();
  }
});
["soldeInitial","tauxInteret","tauxRetenue","conventionAnnee","dateFinPeriode"].forEach(id =>
  document.getElementById(id).addEventListener("input", render)
);
["joursValeurVersement","joursValeurRetrait"].forEach(id =>
  document.getElementById(id).addEventListener("input", () => {
    updateValueDate();
    render();
  })
);
document.getElementById("operationDate").addEventListener("input", updateValueDate);
document.getElementById("type").addEventListener("change", updateValueDate);
holidayTextarea.addEventListener("input", () => {
  updateValueDate();
  render();
});
updateValueDate();
render();
document.getElementById("btnAjouterTaux").addEventListener("click", function () {
    const container = document.getElementById("containerTaux");

    const newPeriod = document.createElement("div");
    newPeriod.className = "interest-rate-period";

    newPeriod.innerHTML = `
        <hr>

        <label>Taux annuel (%)</label>
        <input type="number" class="interest-rate" step="0.01" placeholder="Ex: 4">

        <label>Date début période</label>
        <input type="date" class="rate-start">

        <label>Date fin période</label>
        <input type="date" class="rate-end">
    `;

    container.appendChild(newPeriod);
});