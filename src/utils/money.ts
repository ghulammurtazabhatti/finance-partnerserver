// How amounts are written in chat messages: "Rs 12,000"
export const rs = (amount: number) => `${amount < 0 ? '-' : ''}Rs ${Math.abs(amount).toLocaleString('en-US')}`;
