export interface DefaultCategory {
  id: string;
  name: string;
  type: 'income' | 'expense';
  color: string;
}

export const DEFAULT_CATEGORIES: DefaultCategory[] = [
  { id: 'exp-alimentacao', name: 'Alimentação', type: 'expense', color: '#E4572E' },
  { id: 'exp-moradia', name: 'Moradia', type: 'expense', color: '#3D5A80' },
  { id: 'exp-transporte', name: 'Transporte', type: 'expense', color: '#F2A541' },
  { id: 'exp-saude', name: 'Saúde', type: 'expense', color: '#2A9D8F' },
  { id: 'exp-lazer', name: 'Lazer', type: 'expense', color: '#8E6BBF' },
  { id: 'exp-outros', name: 'Outros', type: 'expense', color: '#7A8794' },
  { id: 'inc-salario', name: 'Salário', type: 'income', color: '#2E9E5B' },
  { id: 'inc-outros', name: 'Outros', type: 'income', color: '#5DB37E' },
];

export const DEFAULT_ACCOUNT_ID = 'carteira';
