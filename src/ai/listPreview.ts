// "Add many": pasted text becomes a card. It is saved through the same confirm as a chat card.
import { parseCustomerList, parseProductList } from '../services/listParser';
import { saveAction } from './agentService';
import { listCard } from './batch';
import { proposeCustomers } from './customerActions';
import { batchCard, proposeProducts } from './propose';

export async function previewList(userId: string, text: string, kind: 'products' | 'customers' = 'products') {
  const customers = kind === 'customers';
  const { items, ask } = customers
    ? await proposeCustomers(userId, parseCustomerList(text))
    : await proposeProducts(userId, parseProductList(text));
  const example = customers ? 'name phone' : 'name price unit';
  const card = items.length ? batchCard(items, ask) : { reply: ask || `I could not read any ${kind}. Write one per line: ${example}.` };
  if (card.proposal?.data.type !== 'batch') return { reply: card.reply };
  const action = await saveAction(userId, card.proposal.data, card.proposal.summary, 'business');
  return { reply: card.reply, pendingAction: { id: action.id as string, summary: action.summary }, list: listCard(card.proposal.data) };
}
