import { expect, it } from "vitest";
import { taskSavings } from "../../client/src/lib/taskSavings";

it("confirms DIY and purchase savings only on completed tasks", () => {
  const products = [{ observedPrice: "100", purchasedPrice: "75", currency: "USD" }];
  expect(taskSavings({ status: "pending", isDiy: true, diySavings: "200" }, products)).toEqual({ confirmed: 0, projected: 225 });
  expect(taskSavings({ status: "completed", isDiy: true, diySavings: "200" }, products)).toEqual({ confirmed: 225, projected: 0 });
});
it("does not treat missing purchases, overpayments, or other currencies as savings", () => {
  expect(taskSavings({ status: "completed" }, [{ observedPrice: "100" }, { observedPrice: "100", purchasedPrice: "120" }, { observedPrice: "100", purchasedPrice: "50", currency: "EUR" }]).confirmed).toBe(0);
});
