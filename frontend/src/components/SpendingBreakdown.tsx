import saveMoneyIllustration from "@/assets/save-money-illustration.png";

type SpendingCategory = {
  label: string;
  amount: number;
  color: string;
  percent: number;
};

const categories: SpendingCategory[] = [
  { label: "Food and Drinks", amount: 872400, color: "bg-category-grocery", percent: 65 },
  { label: "Shopping", amount: 1378200, color: "bg-category-shopping", percent: 100 },
  { label: "Housing", amount: 928500, color: "bg-category-housing", percent: 70 },
  { label: "Transportation", amount: 420700, color: "bg-category-entertainment", percent: 30 },
  { label: "Vehicle", amount: 520000, color: "bg-category-vehicle", percent: 38 },
];

const formatNum = (n: number) => n.toLocaleString("id-ID");

const SpendingBreakdown = () => {
  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <h3 className="font-bold text-foreground text-base">Where your money go?</h3>

      {/* Categories */}
      <div className="flex flex-col gap-4">
        {categories.map((cat) => (
          <div key={cat.label}>
            <div className="flex justify-between text-sm mb-1.5">
              <span className="text-muted-foreground">{cat.label}</span>
              <span className="font-semibold text-foreground">{formatNum(cat.amount)}</span>
            </div>
            <div className="h-1.5 rounded-full bg-muted">
              <div
                className={`h-full rounded-full ${cat.color} transition-all`}
                style={{ width: `${cat.percent}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Save more card */}
      <div className="bg-savings-bg rounded-xl p-5 mt-2">
        <img src={saveMoneyIllustration} alt="Save money" className="w-28 mx-auto mb-3" />
        <h4 className="font-bold text-savings-fg text-center">Save more money</h4>
        <p className="text-xs text-sidebar-dark-fg text-center mt-1 mb-4">
          eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim.
        </p>
        <button className="w-full py-2.5 border border-savings-fg text-savings-fg rounded-lg text-sm font-semibold hover:bg-savings-fg/10 transition-colors">
          VIEW TIPS
        </button>
      </div>
    </div>
  );
};

export default SpendingBreakdown;
