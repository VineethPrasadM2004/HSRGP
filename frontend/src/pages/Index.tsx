import Sidebar from "@/components/Sidebar";
import ExpenseList from "@/components/ExpenseList";
import MiniBarChart from "@/components/MiniBarChart";
import SpendingBreakdown from "@/components/SpendingBreakdown";

const Index = () => {
  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar />

      {/* Main content */}
      <main className="flex-1 p-8 overflow-auto">
        <div className="max-w-5xl mx-auto flex gap-8">
          {/* Left: Expenses */}
          <div className="flex-1 min-w-0">
            {/* Header */}
            <div className="flex items-center justify-between mb-1">
              <h1 className="text-3xl font-bold text-foreground">Expenses</h1>
              <div className="flex -space-x-2">
                {[
                  "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=40&h=40&fit=crop&crop=face",
                  "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=40&h=40&fit=crop&crop=face",
                  "https://images.unsplash.com/photo-1527980965255-d3b416303d12?w=40&h=40&fit=crop&crop=face",
                ].map((src, i) => (
                  <img key={i} src={src} alt="" className="w-8 h-8 rounded-full border-2 border-card object-cover" />
                ))}
                <div className="w-8 h-8 rounded-full border-2 border-card bg-muted flex items-center justify-center text-[10px] font-semibold text-muted-foreground">
                  +
                </div>
              </div>
            </div>
            <p className="text-sm text-muted-foreground mb-6">01 - 25 March, 2020</p>

            {/* Bar Chart */}
            <div className="bg-card rounded-xl p-5 mb-6 border border-border">
              <MiniBarChart />
            </div>

            {/* Expense list */}
            <ExpenseList />
          </div>

          {/* Right: Spending breakdown */}
          <div className="w-72 shrink-0">
            <SpendingBreakdown />
          </div>
        </div>
      </main>
    </div>
  );
};

export default Index;
