const data = [3, 2, 4, 3, 2, 5, 3, 2, 4, 6, 3, 2, 5, 3, 2, 4, 3, 7, 5, 8, 10, 7, 9, 12, 8];

const MiniBarChart = () => {
  const max = Math.max(...data);
  return (
    <div className="flex items-end gap-[3px] h-16">
      {data.map((val, i) => (
        <div
          key={i}
          className="w-2 rounded-sm bg-chart-bar transition-all"
          style={{ height: `${(val / max) * 100}%` }}
        />
      ))}
    </div>
  );
};

export default MiniBarChart;
