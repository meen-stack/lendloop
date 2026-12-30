import { describe, expect, test, vi, beforeEach } from "vitest";
import { api } from "../_generated/api";
import { setup, TODAY, day } from "../test.setup";

const drill = { name: "Cordless drill", category: "power_tools", condition: "good", description: "18V, two batteries" } as const;

beforeEach(() => {
  vi.stubEnv("ADMIN_EMAILS", "admin@lendloop.test");
  vi.stubEnv("N8N_REQUEST_WEBHOOK_URL", "");
  vi.stubEnv("N8N_OUTBOUND_SECRET", "");
});

describe("public page", () => {
  test("shows name and category only, and hides tools that are out", async () => {
    const { t, as } = setup();
    const ada = await as("Ada Lovelace", "ada@lendloop.test");
    const bo = await as("Bo Peep", "bo@lendloop.test");
    const drillId = await ada.mutation(api.tools.create, drill);
    await ada.mutation(api.tools.create, { ...drill, name: "Hedge trimmer", category: "garden" });

    const list = await t.query(api.tools.publicList, { today: TODAY });
    expect(list).toHaveLength(2);
    for (const row of list) expect(Object.keys(row).sort()).toEqual(["category", "name"]);

    const loanId = await bo.mutation(api.loans.request, { toolId: drillId, startDate: TODAY, endDate: day(2) });
    await ada.mutation(api.loans.decide, { loanId, decision: "approve" });
    expect(await t.query(api.tools.publicList, { today: TODAY })).toEqual([
      { name: "Hedge trimmer", category: "garden" },
    ]);
  });

  test("signed out visitors can't use member functions", async () => {
    const { t } = setup();
    await expect(t.query(api.tools.browse, { today: TODAY })).rejects.toThrow(/Sign in/);
    await expect(t.mutation(api.tools.create, drill)).rejects.toThrow(/Sign in/);
  });
});

describe("listings", () => {
  test("only the owner can edit; owner or admin can remove", async () => {
    const { as } = setup();
    const ada = await as("Ada", "ada@lendloop.test");
    const bo = await as("Bo", "bo@lendloop.test");
    const admin = await as("Ana Admin", "admin@lendloop.test");
    const toolId = await ada.mutation(api.tools.create, drill);

    await expect(bo.mutation(api.tools.update, { toolId, ...drill, name: "Mine now" })).rejects.toThrow(/own listings/);
    await expect(admin.mutation(api.tools.update, { toolId, ...drill, name: "Edited" })).rejects.toThrow(/own listings/);
    await expect(bo.mutation(api.tools.remove, { toolId })).rejects.toThrow(/own listings/);

    await admin.mutation(api.tools.remove, { toolId });
    expect(await ada.query(api.tools.mine, { today: TODAY })).toHaveLength(0);
  });

  test("validates input on the server", async () => {
    const { as } = setup();
    const ada = await as("Ada", "ada@lendloop.test");
    await expect(ada.mutation(api.tools.create, { ...drill, name: "x" })).rejects.toThrow(/Name/);
    await expect(ada.mutation(api.tools.create, { ...drill, description: "y".repeat(300) })).rejects.toThrow(/Description/);
  });
});

describe("loans", () => {
  test("full lifecycle, enforced per role", async () => {
    const { as } = setup();
    const ada = await as("Ada", "ada@lendloop.test");
    const bo = await as("Bo", "bo@lendloop.test");
    const cy = await as("Cy", "cy@lendloop.test");
    const toolId = await ada.mutation(api.tools.create, drill);

    await expect(ada.mutation(api.loans.request, { toolId, startDate: TODAY, endDate: day(1) })).rejects.toThrow(/own tool/);
    const loanId = await bo.mutation(api.loans.request, { toolId, startDate: TODAY, endDate: day(3) });
    await expect(bo.mutation(api.loans.request, { toolId, startDate: day(5), endDate: day(6) })).rejects.toThrow(/already have/);

    // Neither the borrower nor a stranger can answer it.
    await expect(bo.mutation(api.loans.decide, { loanId, decision: "approve" })).rejects.toThrow(/Only the lender/);
    await expect(cy.mutation(api.loans.decide, { loanId, decision: "approve" })).rejects.toThrow(/Only the lender/);

    const clashId = await cy.mutation(api.loans.request, { toolId, startDate: day(2), endDate: day(4) });
    await ada.mutation(api.loans.decide, { loanId, decision: "approve" });

    // The overlapping request was declined automatically.
    const cyView = await cy.query(api.loans.myRequests, {});
    expect(cyView.find((l) => l._id === clashId)?.status).toBe("declined");
    await expect(cy.mutation(api.loans.request, { toolId, startDate: day(1), endDate: day(2) })).rejects.toThrow(/booked/);

    await expect(ada.mutation(api.tools.remove, { toolId })).rejects.toThrow(/returned/);
    await expect(bo.mutation(api.loans.markReturned, { loanId })).rejects.toThrow(/Only the lender/);
    await ada.mutation(api.loans.markReturned, { loanId });

    const incoming = await ada.query(api.loans.incoming, {});
    expect(incoming.find((l) => l._id === loanId)?.status).toBe("returned");
    // Other people only ever see a first name.
    expect(incoming[0].borrower).toEqual({ firstName: expect.any(String) });
  });

  test("borrowers cancel their own waiting requests only", async () => {
    const { as } = setup();
    const ada = await as("Ada", "ada@lendloop.test");
    const bo = await as("Bo", "bo@lendloop.test");
    const toolId = await ada.mutation(api.tools.create, drill);
    const loanId = await bo.mutation(api.loans.request, { toolId, startDate: TODAY, endDate: day(1) });
    await expect(ada.mutation(api.loans.cancel, { loanId })).rejects.toThrow(/Only the borrower/);
    await bo.mutation(api.loans.cancel, { loanId });
    await expect(ada.mutation(api.loans.decide, { loanId, decision: "approve" })).rejects.toThrow(/already been answered/);
  });

  test("rejects bad date ranges", async () => {
    const { as } = setup();
    const ada = await as("Ada", "ada@lendloop.test");
    const bo = await as("Bo", "bo@lendloop.test");
    const toolId = await ada.mutation(api.tools.create, drill);
    await expect(bo.mutation(api.loans.request, { toolId, startDate: day(3), endDate: day(1) })).rejects.toThrow(/before/);
    await expect(bo.mutation(api.loans.request, { toolId, startDate: TODAY, endDate: day(40) })).rejects.toThrow(/30 days/);
    await expect(bo.mutation(api.loans.request, { toolId, startDate: "soon", endDate: day(1) })).rejects.toThrow(/date/);
  });
});

describe("admin", () => {
  test("admin only functions refuse regular users", async () => {
    const { as } = setup();
    const ada = await as("Ada", "ada@lendloop.test");
    await expect(ada.query(api.admin.allLoans, {})).rejects.toThrow(/Admins only/);
    await expect(ada.mutation(api.admin.setTrustedLender, { userId: ada.id, trusted: true })).rejects.toThrow(/Admins only/);
  });

  test("admin sees every loan and can vouch for a lender", async () => {
    const { as } = setup();
    const ada = await as("Ada", "ada@lendloop.test");
    const bo = await as("Bo", "bo@lendloop.test");
    const admin = await as("Ana", "admin@lendloop.test");
    const toolId = await ada.mutation(api.tools.create, drill);
    await bo.mutation(api.loans.request, { toolId, startDate: TODAY, endDate: day(1) });

    expect(await admin.query(api.admin.allLoans, {})).toHaveLength(1);
    await admin.mutation(api.admin.setTrustedLender, { userId: ada.id, trusted: true });
    const tools = await bo.query(api.tools.browse, { today: TODAY });
    expect(tools[0].lender).toEqual({ firstName: "Ada", trusted: true });
  });

  test("an unverified email never becomes admin", async () => {
    const { t } = setup();
    const sneaky = t.withIdentity({ subject: "x", name: "X", email: "admin@lendloop.test", emailVerified: false });
    await sneaky.mutation(api.users.sync, {});
    expect((await sneaky.query(api.users.me, {}))?.role).toBe("user");
  });
});
