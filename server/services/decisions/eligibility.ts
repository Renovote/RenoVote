import type { DecisionSettings, Pool, ProjectRole } from "../../../contracts/decisions";

export interface VoterContext {
  pool: Pool;
  /** The voter's project role; only meaningful for the household pool. */
  role?: ProjectRole | null;
}

export interface EligibilityContext {
  slotId?: string;
}

/**
 * Eligibility is a list of rules, not a single check, so later rules (guests
 * cannot vote on bedrooms, kids do not vote on the parents' room) can be added
 * without reshaping the data model. A voter is eligible only if no rule says no.
 */
export type EligibilityRule = (voter: VoterContext, context: EligibilityContext) => boolean;

const CONTRIBUTOR_ROLES: readonly ProjectRole[] = ["owner", "manager", "collaborator"];

export function poolRule(settings: Pick<DecisionSettings, "householdVoters" | "pools">): EligibilityRule {
  return (voter) => {
    if (voter.pool === "household") {
      if (!voter.role) return false;
      return settings.householdVoters === "members" || CONTRIBUTOR_ROLES.includes(voter.role);
    }
    return settings.pools[voter.pool];
  };
}

export function defaultEligibilityRules(settings: Pick<DecisionSettings, "householdVoters" | "pools">): EligibilityRule[] {
  return [poolRule(settings)];
}

export function isEligible(rules: EligibilityRule[], voter: VoterContext, context: EligibilityContext = {}): boolean {
  return rules.every((rule) => rule(voter, context));
}
