import type { PropertyUnit, RentHistoryPoint, Tenant } from './models';

interface PropertyReport {
  property: PropertyUnit;
  location: string;
  composition: string;
  manager: string;
  tenant?: Tenant;
  entryDate?: string;
  periodicity: string;
  history: RentHistoryPoint[];
  date: string;
}

const money = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const monthFormat = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function formatMoney(value: number): string {
  return money.format(value).replace(/[\u00A0\u202F]/g, ' ') + ' F CFA';
}

function formatDate(value?: string): string {
  return value ? value.slice(0, 10).split('-').reverse().join('/') : 'Non renseignée';
}

export function propertyReportMonths(reportDate: string, history: RentHistoryPoint[]) {
  const [year, month] = reportDate.split('-').map(Number);
  return Array.from({ length: 16 }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 16 + index));
    const key = date.toISOString().slice(0, 7);
    const points = history.filter((point) => point.month === key);
    return {
      label: monthFormat.format(date),
      hasActivity: points.some((point) => point.expectedAmount > 0 || point.paidAmount > 0 || point.deductionAmount > 0),
      expected: points.reduce((sum, point) => sum + point.expectedAmount, 0),
      paid: points.reduce((sum, point) => sum + point.paidAmount, 0),
      deducted: points.reduce((sum, point) => sum + point.deductionAmount, 0),
      remaining: points.reduce((sum, point) => sum + point.remainingAmount, 0),
    };
  });
}

export async function createPropertyPdf(report: PropertyReport) {
  const [{ jsPDF }, { autoTable }, logoResponse] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    fetch('togo-habitat-logo.png'),
  ]);
  if (!logoResponse.ok) throw new Error('Logo Togo Habitat indisponible.');
  const logo = new Uint8Array(await logoResponse.arrayBuffer());
  const document = new jsPDF({ format: 'a4', unit: 'mm', compress: true, putOnlyUsedFonts: true });
  const width = document.internal.pageSize.getWidth();
  const height = document.internal.pageSize.getHeight();
  const margin = 11;
  const contentWidth = width - 2 * margin;
  const { property, tenant } = report;
  const months = propertyReportMonths(report.date, report.history);
  const unpaid = report.history.reduce((total, point) => total + point.remainingAmount, 0);
  const date = formatDate(report.date);

  document.setProperties({ title: 'Fiche du lot', subject: 'Suivi locatif', creator: 'Togo Habitat' });
  document.setFillColor('#EAF4EF');
  document.rect(0, 0, width, 24, 'F');
  const logoBox = 17;
  const logoSize = document.getImageProperties(logo);
  const logoScale = logoBox / Math.max(logoSize.width, logoSize.height);
  const logoWidth = logoSize.width * logoScale;
  const logoHeight = logoSize.height * logoScale;
  document.addImage(logo, 'PNG', margin + (logoBox - logoWidth) / 2, (24 - logoHeight) / 2,
    logoWidth, logoHeight, 'togo-habitat');

  const titleX = margin + logoBox + 4;
  document.setTextColor('#347259');
  document.setFontSize(9);
  document.text('TOGO HABITAT', titleX, 8);
  document.text('Situation au ' + date, width - margin, 8, { align: 'right' });
  document.setTextColor('#285D48');
  document.setFont('helvetica', 'bold');
  document.setFontSize(19);
  document.text('Fiche du lot', titleX, 18);

  let summaryEnd = 28;
  autoTable(document, {
    startY: summaryEnd,
    margin: { left: margin, right: margin, top: 16, bottom: 17 },
    theme: 'plain',
    head: [[{ content: 'Lot et gérance', colSpan: 2 }, { content: 'Locataire actuel', colSpan: 2 }]],
    headStyles: { fillColor: '#EAF4EF', textColor: '#285D48' },
    styles: {
      fontSize: 9,
      cellPadding: { top: 1, right: 1.4, bottom: 1, left: 1.4 },
      overflow: 'linebreak',
      textColor: '#20322A',
    },
    columnStyles: {
      0: { cellWidth: 31, fontStyle: 'bold' },
      1: { cellWidth: 63 },
      2: { cellWidth: 29, fontStyle: 'bold' },
      3: { cellWidth: 65 },
    },
    body: [
      ['Localisation', report.location, 'Nom', tenant?.fullName || (property.tenantId ? 'Non renseigné' : 'Lot libre')],
      ['Catégorie', property.category, 'Téléphone', tenant?.phone || '-'],
      ['Composition', report.composition, 'E-mail', tenant?.email || '-'],
      ['Gérant', report.manager, 'Date d’entrée', tenant ? formatDate(report.entryDate) : '-'],
      ['Loyer mensuel', formatMoney(property.rent), 'Périodicité', tenant ? report.periodicity : '-'],
      ['Charges mensuelles', formatMoney(property.charges), 'Caution reçue', tenant ? formatMoney(tenant.depositPaidAmount) : '-'],
      ['Caution prévue', formatMoney(property.deposit), 'Caution restante', tenant ? formatMoney(tenant.depositBalance) : '-'],
    ],
    didDrawPage: ({ cursor }) => { summaryEnd = cursor?.y ?? summaryEnd; },
  });

  if (summaryEnd + 33 > height - 17) {
    document.addPage();
    summaryEnd = 14;
  }
  document.setFillColor('#EAF4EF');
  document.roundedRect(margin, summaryEnd + 3, contentWidth, 11, 2, 2, 'F');
  document.setTextColor('#285D48');
  document.setFont('helvetica', 'bold');
  document.setFontSize(11);
  document.text('Total des impayés à ce jour', margin + 3, summaryEnd + 10);
  document.text(formatMoney(unpaid), width - margin - 3, summaryEnd + 10, { align: 'right' });

  document.setTextColor('#20322A');
  document.setFontSize(12);
  document.text('Historique des paiements sur 16 mois', margin, summaryEnd + 20);
  let tableEnd = summaryEnd + 23;
  autoTable(document, {
    startY: tableEnd,
    margin: { left: margin, right: margin, top: 16, bottom: 18 },
    theme: 'striped',
    head: [['Mois', 'Loyer dû', 'Encaissé', 'Caution déduite', 'Impayé']],
    headStyles: { fillColor: '#285D48', textColor: '#FFFFFF' },
    styles: {
      fontSize: 9,
      cellPadding: { top: 1.1, right: 1.6, bottom: 1.1, left: 1.6 },
      textColor: '#20322A',
    },
    alternateRowStyles: { fillColor: '#F3F7F5' },
    columnStyles: { 0: { cellWidth: 42 }, 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right', fontStyle: 'bold' } },
    body: months.map((month) => [
      month.label,
      ...[month.expected, month.paid, month.deducted, month.remaining]
        .map((amount) => month.hasActivity ? formatMoney(amount) : '-'),
    ]),
    didDrawPage: ({ cursor }) => { tableEnd = cursor?.y ?? tableEnd; },
  });

  const periodNote = 'Un tiret indique un mois sans échéance ni règlement enregistré.';
  if (tableEnd + 8 > height - 13) {
    document.addPage();
    tableEnd = 12;
  }
  document.setFont('helvetica', 'normal');
  document.setFontSize(8);
  document.setTextColor('#52665D');
  document.text(periodNote, margin, tableEnd + 6);
  for (let page = 1; page <= document.getNumberOfPages(); page++) {
    document.setPage(page);
    document.setDrawColor('#D8E6DE');
    document.line(margin, height - 12, width - margin, height - 12);
    document.setTextColor('#52665D');
    document.setFont('helvetica', 'normal');
    document.setFontSize(8);
    document.text('Suivi locatif - ' + date, margin, height - 7);
    document.text(`${page} / ${document.getNumberOfPages()}`, width - margin, height - 7, { align: 'right' });
  }
  return document;
}
