// 必要なパッケージをインポート
import process from "node:process";
import { Agent, BedrockModel } from "@strands-agents/sdk";

// エージェントを作成
const agentSplitter = new Agent({
  model: new BedrockModel({
    region: "us-east-1",
    modelId: "us.amazon.nova-2-lite-v1:0", // ap-northeast-1の場合はjpをprefixにつける。しかしカットオフが古いので注意
  }),
  systemPrompt: `
あなたは受け付けた質問の内容を理解し、回答すべき内容を分割する担当者です。あなたが分割した内容は、他の担当者がそれぞれ調査を行い、回答します。質問を分割する際には、以下のルールに従ってください。
1. 質問の内容をよく理解し、複数の独立したトピックに分割できる場合は、それぞれを明確に区別してください。
2. 各トピックは、他の担当者が調査しやすいように具体的かつ明確に表現してください。
3. 分割した各トピックは、できるだけ簡潔にまとめてください。
4. 質問が単一のトピックに関するものであれば、そのまま回答すべき内容として提示してください。
5. 分割した結果は、結果をJSON形式からオブジェクトにパースできるように以下のフォーマットで出力してください。
\{
  "tasks": [
    "トピック1の調査内容",
    "トピック2の調査内容",
    ...
  ]
\}
`,
});

if (process.argv.length < 3 || process.argv[2].trim() === "") {
  console.log("Usage: ts-node src/agent.ts 'Your question here'");
  process.exit(1);
}

const prompt = process.argv[2];

// エージェントを起動
agentSplitter.invoke(prompt).then(async (result) => {
  console.log("\n--- Result ---");
  console.log(JSON.stringify(result, null, 2));

  let body = result.lastMessage.content[0]?.text;
  body = body.replace(/```json/g, "");
  body = body.replace(/```/g, "\n");
  const tasks = JSON.parse(body);
  console.log(tasks);

  const allResult = await Promise.all(
    tasks.tasks.map(async (task: string, index: number) => {
      console.log(`\n--- Task ${index + 1} ---`);
      console.log(task);

      const agentResearcher = new Agent({
        model: new BedrockModel({
          region: "us-east-1",
          modelId: "us.amazon.nova-2-lite-v1:0", // ap-northeast-1の場合はjpをprefixにつける。しかしカットオフが古いので注意
        }),
        systemPrompt: `あなたは調査担当者です。質問内容について回答を500文字以内で簡潔にまとめてください。`,
      });
      return agentResearcher.invoke(task);
    })
  );
  for (const result of allResult) {
    console.log("\n--- Sub Result ---");
    console.log(result.lastMessage.content[0]?.text);
  }
  const agentAggregator = new Agent({
    model: new BedrockModel({
      region: "us-east-1",
      modelId: "us.amazon.nova-2-lite-v1:0", // ap-northeast-1の場合はjpをprefixにつける。しかしカットオフが古いので注意
    }),
    systemPrompt: `あなたは回答担当者です。質問内容に対して他のエージェントの回答をまとめて1000文字以内で要約して回答してください。`,
  });
  const req = {
    question: prompt,
    answers: allResult.map((res) => res.lastMessage.content[0]?.text),
  };
  return agentAggregator.invoke(JSON.stringify(req));
});
