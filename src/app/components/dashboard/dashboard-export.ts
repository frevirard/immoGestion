import type { Cell, Row } from 'write-excel-file/browser';
import type { ImmoStore } from '../../immo-store';
import type { ExpenseCategory, RentHistoryPoint } from '../../models';

type ExportStore = Pick<ImmoStore,
  'visibleProperties' | 'visibleExpenses' | 'getManagerName' | 'getTenantForProperty' |
  'rentHistoryForProperty' | 'paymentHistoryForProperty' | 'occupancyHistoryForProperty'
>;

function sheet(name: string, widths: number[], headers: string[], rows: Row[]) {
  const header: Row = headers.map((value) => ({
    value, fontWeight: 'bold', textColor: '#ffffff', backgroundColor: '#285d48', height: 23,
  }));
  return {
    sheet: name,
    columns: widths.map((width) => ({ width })),
    stickyRowsCount: 1,
    showGridLines: false,
    data: [header, ...rows],
  };
}

function numericAmount(value: number | string | null | undefined): number | undefined {
  const amount = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof amount === 'number' && Number.isFinite(amount) ? amount : undefined;
}

function money(value: number): Cell {
  const amount = numericAmount(value);
  return amount === undefined ? null : { value: amount, type: Number, format: '#,##0 "F CFA"' };
}

function dateCell(value?: string | null): Cell {
  if (!value) return null;
  const date = new Date(value.slice(0, 10) + 'T00:00:00Z');
  return Number.isNaN(date.getTime()) ? value : { value: date, type: Date, format: 'dd/mm/yyyy' };
}

export function buildDashboardWorkbook(
  store: ExportStore, date: string, expenseLabel: (value: ExpenseCategory) => string,
) {
  const properties = store.visibleProperties();
  const propertiesById = new Map(properties.map((property) => [property.id, property]));
  const expenses = store.visibleExpenses().filter((expense) => propertiesById.has(expense.propertyId));
  const rents: Row[] = [];
  const receipts: Row[] = [];
  const agents = new Map<string, { name: string; totals: ReturnType<typeof portfolioTotals> }>();
  const sites = new Map<string, { city: string; site: string; totals: ReturnType<typeof portfolioTotals> }>();
  const summary = portfolioTotals();

  const propertyRows = properties.map((property): Row => {
    const city = property.city?.trim() || 'Ville non renseignée';
    const site = property.district?.trim() || 'Quartier/Site non renseigné';
    const agent = store.getManagerName(property.managerId);
    const tenant = store.getTenantForProperty(property);
    const occupancies = store.occupancyHistoryForProperty(property.id);
    const currentOccupancy = occupancies.find((item) => item.tenantId === tenant?.id && !item.endedAt);
    const history = store.rentHistoryForProperty(property.id, date);
    const payments = store.paymentHistoryForProperty(property.id);
    const occupied = Boolean(property.tenantId);
    const agentKey = property.managerId ?? '';
    const siteKey = JSON.stringify([city, site]);
    const agentGroup = agents.get(agentKey) ?? { name: agent, totals: portfolioTotals() };
    const siteGroup = sites.get(siteKey) ?? { city, site, totals: portfolioTotals() };
    agents.set(agentKey, agentGroup);
    sites.set(siteKey, siteGroup);

    for (const totals of [summary, agentGroup.totals, siteGroup.totals]) {
      totals.properties += 1;
      totals.occupied += Number(occupied);
      for (const point of history) addRent(totals, point);
    }

    for (const point of history) {
      rents.push([
        property.id, city, site, property.address, agent, point.tenantName, point.month,
        point.expectedAmount > 0 ? dateCell(point.dueDate) : null, money(point.expectedAmount),
        money(point.paidAmount), money(point.deductionAmount), money(point.remainingAmount),
      ]);
    }
    for (const payment of payments) {
      receipts.push([
        payment.id, property.id, city, site, property.address, store.getManagerName(payment.managerId ?? property.managerId),
        occupancies.find((item) => item.tenantId === payment.tenantId)?.tenantName ?? payment.tenantId,
        payment.month, dateCell(payment.paidAt), money(payment.paidAmount), money(payment.deductionAmount), payment.comment,
      ]);
    }
    return [
      property.id, city, site, property.address, property.category, property.bedroomCount,
      agent, occupied ? 'Loué' : 'Libre', tenant?.fullName, dateCell(currentOccupancy?.startedAt ?? tenant?.startDate),
      money(property.rent), money(property.charges), money(property.deposit),
      tenant ? money(tenant.depositBalance) : null,
    ];
  });

  const expensesTotal = expenses.reduce((sum, expense) => sum + (numericAmount(expense.amount) ?? 0), 0);
  const summaryValues = totalsRow(summary);
  const expenseRows = expenses.map((expense): Row => {
    const property = propertiesById.get(expense.propertyId);
    return [
      expense.id, expense.propertyId, property?.city, property?.district, property?.address,
      expense.managerName, dateCell(expense.expenseDate), expenseLabel(expense.category), money(expense.amount),
      expense.comment, expense.attachmentName,
    ];
  });
  const scopeHeaders = ['Lots', 'Loués', 'Libres', 'Loyers dus', 'Encaissé', 'Caution déduite', 'Impayés'];

  return [
    sheet('Synthèse', [29, 22], ['Indicateur', 'Valeur'], [
      ['Situation au', dateCell(date)],
      ...scopeHeaders.map((label, index): Row => [label, summaryValues[index]]),
      ['Dépenses', money(expensesTotal)],
      ['Encaissement net', money(summary.paid - expensesTotal)],
    ]),
    sheet('Lots', [27, 21, 26, 34, 20, 12, 27, 14, 30, 17, 18, 19, 18, 22],
      ['Identifiant du lot', 'Ville', 'Quartier/Site', 'Adresse', 'Catégorie', 'Chambres', 'Gérant', 'Occupation',
        'Locataire actuel', 'Date d’entrée', 'Loyer mensuel', 'Charges mensuelles', 'Caution prévue', 'Caution restante'],
      propertyRows),
    sheet('Villes et sites', [22, 28, 12, 12, 12, 18, 18, 18, 18], ['Ville', 'Quartier/Site', ...scopeHeaders],
      [...sites.values()].map(({ city, site, totals }) => [city, site, ...totalsRow(totals)])),
    sheet('Agents', [29, 12, 12, 12, 18, 18, 18, 18], ['Gérant', ...scopeHeaders],
      [...agents.values()].map(({ name, totals }) => [name, ...totalsRow(totals)])),
    sheet('Échéances', [27, 21, 26, 34, 25, 30, 14, 16, 18, 18, 18, 18],
      ['Identifiant du lot', 'Ville', 'Quartier/Site', 'Adresse', 'Gérant', 'Locataire', 'Mois',
        'Date d’échéance', 'Loyer dû', 'Encaissé', 'Caution déduite', 'Impayé'], rents),
    sheet('Encaissements', [28, 27, 21, 26, 34, 25, 30, 14, 18, 17, 18, 42],
      ['Identifiant du paiement', 'Identifiant du lot', 'Ville', 'Quartier/Site', 'Adresse', 'Gérant',
        'Locataire', 'Mois', 'Date du versement', 'Encaissé', 'Caution déduite', 'Commentaire'], receipts),
    sheet('Dépenses', [28, 27, 21, 26, 34, 25, 15, 23, 18, 42, 30],
      ['Identifiant de dépense', 'Identifiant du lot', 'Ville', 'Quartier/Site', 'Adresse', 'Gérant',
        'Date', 'Catégorie', 'Montant', 'Commentaire', 'Nom du justificatif'], expenseRows),
  ];
}

function portfolioTotals() {
  return { properties: 0, occupied: 0, expected: 0, paid: 0, deducted: 0, remaining: 0 };
}

function addRent(total: ReturnType<typeof portfolioTotals>, point: RentHistoryPoint): void {
  total.expected += numericAmount(point.expectedAmount) ?? 0;
  total.paid += numericAmount(point.paidAmount) ?? 0;
  total.deducted += numericAmount(point.deductionAmount) ?? 0;
  total.remaining += numericAmount(point.remainingAmount) ?? 0;
}

function totalsRow(totals: ReturnType<typeof portfolioTotals>): Row {
  return [
    totals.properties, totals.occupied, totals.properties - totals.occupied, money(totals.expected),
    money(totals.paid), money(totals.deducted), money(totals.remaining),
  ];
}

export async function downloadDashboardWorkbook(
  store: ExportStore, date: string, expenseLabel: (value: ExpenseCategory) => string,
): Promise<void> {
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  await writeExcelFile(buildDashboardWorkbook(store, date, expenseLabel), { worker: false })
    .toFile(`tableau-de-bord-immogestion-${date}.xlsx`);
}
