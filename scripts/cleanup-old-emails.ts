import { prisma } from "../src/clients/prisma";

async function main() {
  const hoursArg = process.argv[2];
  const hours = hoursArg ? parseInt(hoursArg, 10) : 48;

  if (isNaN(hours) || hours <= 0) {
    console.error("❌ Invalid hours parameter. Please provide a positive number.");
    console.log("Usage: npx tsx scripts/cleanup-old-emails.ts [hours]");
    console.log("Example: npx tsx scripts/cleanup-old-emails.ts 48");
    process.exit(1);
  }

  const protectedAddresses = ["info@scems.in", "mahendra@scems.in"];
  const cutoffDate = new Date();
  cutoffDate.setHours(cutoffDate.getHours() - hours);

  console.log("🧹 Starting old email cleanup...");
  console.log(`⏰ Cutoff date: ${cutoffDate.toISOString()}`);
  console.log(`⏰ Deleting emails older than ${hours} hours`);
  console.log(`🔒 Protected addresses: ${protectedAddresses.join(", ")}`);

  const countBefore = await prisma.email.count();
  console.log(`📧 Total emails before cleanup: ${countBefore}`);

  const where = {
    receivedAt: {
      lt: cutoffDate,
    },
    mailboxAddress: {
      address: {
        notIn: protectedAddresses,
      },
    },
  };

  const countToDelete = await prisma.email.count({ where });
  console.log(`📧 Emails to be deleted: ${countToDelete}`);

  if (countToDelete === 0) {
    console.log("✅ No emails to delete. Cleanup complete.");
    await prisma.$disconnect();
    return;
  }

  const result = await prisma.email.deleteMany({ where });

  const countAfter = await prisma.email.count();
  console.log(`✅ Deleted ${result.count} emails`);
  console.log(`📧 Total emails after cleanup: ${countAfter}`);
}

main().catch((e) => {
  console.error("❌ Failed to cleanup emails:", e);
  process.exit(1);
}).finally(async () => {
  await prisma.$disconnect();
});
