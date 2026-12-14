"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

const COLORS = ["#2a5274", "#4d7ea3", "#7aa0bd", "#1e3a4c", "#8fb4c9", "#5c6b73", "#163044", "#c5d5e0"];

export function CategoryPieChart({
  data,
}: {
  data: Array<{ name: string; count: number }>;
}) {
  if (data.length === 0) {
    return <p className="text-sm text-muted-foreground">还没有衣物</p>;
  }

  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="count" nameKey="name" innerRadius={52} outerRadius={84} paddingAngle={2}>
            {data.map((entry, index) => (
              <Cell key={entry.name} fill={COLORS[index % COLORS.length]} />
            ))}
          </Pie>
          <Tooltip />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
