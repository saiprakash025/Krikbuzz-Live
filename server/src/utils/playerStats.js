// Totals computed in code, so the model never has to add up balls.
export function playerStatistics(balls) {
  const batting = new Map();
  const bowling = new Map();

  for (const { innings, batter, bowler, runs, extraType = "none", extraRuns = 0, wicket } of balls) {
    if (batter) {
      const key = `${innings}:${batter}`;
      const row = batting.get(key) ?? { innings, name: batter, runs: 0, ballsFaced: 0, fours: 0, sixes: 0 };
      const offBat = runs - extraRuns;
      row.runs += offBat;
      row.ballsFaced += extraType === "wide" ? 0 : 1;
      row.fours += offBat === 4 ? 1 : 0;
      row.sixes += offBat === 6 ? 1 : 0;
      batting.set(key, row);
    }
    if (bowler) {
      const key = `${innings}:${bowler}`;
      const row = bowling.get(key) ?? { innings, name: bowler, wickets: 0, runsConceded: 0 };
      row.wickets += wicket ? 1 : 0;
      row.runsConceded += extraType === "bye" || extraType === "leg-bye" ? runs - extraRuns : runs;
      bowling.set(key, row);
    }
  }

  const battingRows = [...batting.values()].sort((a, b) => b.runs - a.runs);
  return {
    batting: battingRows,
    bowling: [...bowling.values()].sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded),
    topScorers: battingRows.filter((row) => row.runs === battingRows[0].runs)
  };
}
