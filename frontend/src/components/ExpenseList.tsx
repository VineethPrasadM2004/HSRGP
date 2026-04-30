import { ShoppingCart, Bus, Home, Utensils, Play, MoreHorizontal } from "lucide-react";

type Expense = {
  category: string;
  icon: React.ElementType;
  color: string;
  time: string;
  note: string;
  amount: number;
};

const todayExpenses: Expense[] = [
  { category: "Grocery", icon: ShoppingCart, color: "bg-category-grocery", time: "5:12 pm", note: "Belanja di pasar", amount: -326800 },
  { category: "Transportation", icon: Bus, color: "bg-category-transport", time: "5:12 pm", note: "Naik bus umum", amount: -15000 },
  { category: "Housing", icon: Home, color: "bg-category-housing", time: "5:12 pm", note: "Bayar Listrik", amount: -185750 },
];

const mondayExpenses: Expense[] = [
  { category: "Food and Drink", icon: Utensils, color: "bg-category-food", time: "5:12 pm", note: "Makan Steak", amount: -156000 },
  { category: "Entertainment", icon: Play, color: "bg-category-entertainment", time: "5:12 pm", note: "Nonton Bioskop", amount: -35200 },
];

const formatAmount = (amount: number) => {
  return amount.toLocaleString("id-ID").replace("-", "-");
};

const ExpenseItem = ({ expense }: { expense: Expense }) => (
  <div className="flex items-center gap-4 py-3">
    <div className={`w-10 h-10 rounded-full ${expense.color} flex items-center justify-center text-primary-foreground`}>
      <expense.icon size={18} />
    </div>
    <div className="flex-1 min-w-0">
      <p className="font-semibold text-sm text-foreground">{expense.category}</p>
      <p className="text-xs text-muted-foreground">{expense.time} · {expense.note}</p>
    </div>
    <span className="font-semibold text-sm text-foreground">{formatAmount(expense.amount)}</span>
  </div>
);

const ExpenseList = () => {
  return (
    <div>
      {/* Today */}
      <div className="flex items-center justify-between mb-1">
        <h3 className="font-semibold text-foreground">Today</h3>
        <button className="text-muted-foreground hover:text-foreground">
          <MoreHorizontal size={18} />
        </button>
      </div>
      <div className="divide-y divide-border">
        {todayExpenses.map((e, i) => <ExpenseItem key={i} expense={e} />)}
      </div>

      {/* Monday */}
      <div className="flex items-center justify-between mt-6 mb-1">
        <h3 className="font-semibold text-foreground">Monday, 23 March 2020</h3>
        <button className="text-muted-foreground hover:text-foreground">
          <MoreHorizontal size={18} />
        </button>
      </div>
      <div className="divide-y divide-border">
        {mondayExpenses.map((e, i) => <ExpenseItem key={i} expense={e} />)}
      </div>
    </div>
  );
};

export default ExpenseList;
