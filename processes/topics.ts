import type { Kafka } from "kafkajs";

export const topics = ["opsfleet.agent.v1", "opsfleet.request.v1", "opsfleet.assignment.v1", "opsfleet.dispatch.v1", "opsfleet.simulation.v1"];

export async function ensureTopics(kafka: Kafka) {
  const admin = kafka.admin();
  await admin.connect();
  try {
    const existing = new Set(await admin.listTopics());
    const missing = topics.filter(topic => !existing.has(topic));
    if (!missing.length) return;
    await admin.createTopics({
      waitForLeaders: true,
      topics: missing.map(topic => ({topic, numPartitions: 3, replicationFactor: 1})),
    });
  } finally {
    await admin.disconnect();
  }
}
