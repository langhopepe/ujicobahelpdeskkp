/**
 * Round-robin ticket assignment service.
 *
 * Picks the next active agent (role AGENT) on every call, assigns the ticket
 * (`ticket.agentId`) and notifies the assigned agent by email so agents do not
 * need to be online to receive work.
 *
 * The rotation pointer is kept in memory (seeded from the existing number of
 * assigned tickets) so a server restart continues from roughly the right spot.
 */

const prisma = require("../config/database");
const emailService = require("./email.service");

let rotation = null;

async function initRotation() {
  if (rotation === null) {
    const count = await prisma.ticket
      .count({ where: { agentId: { not: null } } })
      .catch(() => 0);
    rotation = count;
  }
}

/**
 * Pick the next active AGENT (round-robin), or null when none exists.
 */
async function pickAgent(tx = prisma) {
  await initRotation();
  const agents = await tx.agent.findMany({
    where: { active: true, role: "AGENT" },
    orderBy: { createdAt: "asc" },
    select: { id: true, email: true, name: true },
  });
  if (agents.length === 0) return null;
  const agent = agents[rotation % agents.length];
  rotation += 1;
  return agent;
}

/**
 * Assign a ticket to the next agent and email them.
 * Non-fatal: failures never break ticket creation.
 *
 * @param {{ticketId: string, ticketShort: string, issueDescription: string}} params
 * @returns {Promise<{agent: {id: string, email: string, name: string}|null, emailed: boolean}>}
 */
async function assignTicket({ ticketId, ticketShort, issueDescription }) {
  let agent = null;
  try {
    agent = await pickAgent();
    if (agent) {
      await prisma.ticket.update({
        where: { id: ticketId },
        data: { agentId: agent.id },
      });
    }
  } catch (err) {
    console.error("[assign] Gagal menetapkan agent:", err.message);
  }

  let emailed = false;
  if (agent) {
    const result = await emailService.sendTicketAssignedEmail({
      to: agent.email,
      name: agent.name,
      ticketId,
      ticketShort,
      issueDescription,
    });
    emailed = result.sent;
  }

  return { agent, emailed };
}

module.exports = { assignTicket };