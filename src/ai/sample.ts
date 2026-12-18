// Made-up data for the try scripts, so your real data is never sent by them
export const SAMPLE = {
  firstName: 'Ali',
  today: new Date().toISOString().slice(0, 10),
  incomeSources: [
    { name: 'Salary', kind: 'fixed' },
    { name: 'Shop', kind: 'side' },
    { name: 'Freelance', kind: 'side' },
    { name: 'Tuition', kind: 'side' },
  ],
  fixedIncome: 'Rs 100,000',
  sideIncomeThisMonth: 'Rs 0',
  thisMonth: { plannedSpending: 'Rs 57,000', spentSoFar: 'Rs 30,000', expectedSaving: 'Rs 43,000' },
  todayItems: [
    { name: 'Milk', amount: 'Rs 200', kind: 'daily' },
    { name: 'Vegetables', amount: 'Rs 300', kind: 'daily' },
  ],
  planItems: [
    { name: 'Rent', type: 'monthly', amount: 'Rs 25,000', perMonth: 'Rs 25,000' },
    { name: 'Hotel meal', type: 'weekly', amount: 'Rs 3,000', perMonth: 'Rs 12,000' },
  ],
  goals: [
    { name: 'PC upgrade', saved: 'Rs 40,000', target: 'Rs 150,000' },
    { name: 'Computer chair', saved: 'Rs 15,000', target: 'Rs 45,000' },
  ],
  monthEnd: { canSaveNow: true, alreadyClosed: false, suggested: 'Rs 43,000' },
};
