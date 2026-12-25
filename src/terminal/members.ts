// Text view for trying out member generation: npm run members -- [how many] [seed]
import memberData from "../game/data/members.json";
import { findDataProblems, fullName, generateMember, type MemberData } from "../game/members";
import { Random } from "../game/random";

const data: MemberData = memberData;
const problems = findDataProblems(data);
if (problems.length > 0) {
  console.log("Still needed before members can be generated:\n");
  for (const problem of problems) console.log(`- ${problem}`);
} else {
  const count = Number(process.argv[2] ?? 1);
  const seed = Number(process.argv[3] ?? Math.floor(Math.random() * 2 ** 32));
  const random = new Random(seed);
  const taken = new Set<string>();
  console.log(`Seed ${seed}\n`);
  for (let i = 0; i < count; i++) {
    const m = generateMember(data, taken, random);
    taken.add(fullName(m));
    console.log(
      `${fullName(m)} | ${m.className} | ${m.title} (${m.memberType}) | ` +
        `${m.traits.join(", ")} | ${m.health.current}/${m.health.max}`,
    );
  }
}
