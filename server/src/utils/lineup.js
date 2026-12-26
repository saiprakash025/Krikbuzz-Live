const squad = (prefix, names) => names.map((name) => `${prefix} ${name}`);
const names = ["Arjun", "Dev", "Kabir", "Rohan", "Vikram", "Neel", "Sameer", "Ishan", "Aditya", "Manav", "Yash"];
// Fictional players. Odd innings bat for Blue, even innings for Gold.
export const squads = [squad("Blue", names), squad("Gold", names)];

// Who is on strike, at the other end and bowling for this delivery.
// Returns `allOut` when the previous ball was the tenth wicket.
export function lineupFor(last, { innings, over }) {
  const batting = squads[(innings - 1) % 2];
  const bowling = squads[innings % 2];
  const bowler = bowling[10 - ((over - 1) % 5)];

  if (!last?.batter || last.innings !== innings) {
    return { batter: batting[0], nonStriker: batting[1], bowler };
  }

  let { batter, nonStriker } = last;
  if (last.wicket) {
    const next = Math.max(batting.indexOf(batter), batting.indexOf(nonStriker)) + 1;
    if (next >= batting.length) {
      return { allOut: true };
    }
    batter = batting[next];
  } else if ((last.runs - (last.extraRuns ?? 0)) % 2 === 1) {
    [batter, nonStriker] = [nonStriker, batter];
  }
  if (last.over !== over) {
    [batter, nonStriker] = [nonStriker, batter];
  }
  return { batter, nonStriker, bowler };
}
