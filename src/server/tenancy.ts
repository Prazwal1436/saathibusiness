import "server-only";

import { collections } from "@/lib/collections";
import type {
  BusinessDoc,
  MembershipDoc,
  PlanDoc,
  SubscriptionDoc,
} from "@/lib/types";

export interface BusinessSummary {
  business: BusinessDoc;
  membership: MembershipDoc;
  subscription: SubscriptionDoc | null;
  plan: PlanDoc | null;
}

export async function listBusinessesForUser(
  userId: string,
): Promise<BusinessSummary[]> {
  const { businesses, memberships, subscriptions, plans } = await collections();

  const ownMemberships = await memberships
    .find({ userId })
    .sort({ createdAt: 1 })
    .toArray();
  if (ownMemberships.length === 0) return [];

  const businessIds = ownMemberships.map((membership) => membership.businessId);
  const [businessDocs, subscriptionDocs] = await Promise.all([
    businesses.find({ _id: { $in: businessIds } }).toArray(),
    subscriptions.find({ businessId: { $in: businessIds } }).toArray(),
  ]);

  const planIds = subscriptionDocs.map((subscription) => subscription.planId);
  const planDocs = planIds.length
    ? await plans.find({ _id: { $in: planIds } }).toArray()
    : [];

  const businessById = new Map(businessDocs.map((b) => [b._id, b]));
  const subscriptionByBusiness = new Map(
    subscriptionDocs.map((s) => [s.businessId, s]),
  );
  const planById = new Map(planDocs.map((p) => [p._id, p]));

  return ownMemberships
    .map((membership) => {
      const business = businessById.get(membership.businessId);
      if (!business) return null;
      const subscription = subscriptionByBusiness.get(business._id) ?? null;
      return {
        business,
        membership,
        subscription,
        plan: subscription ? planById.get(subscription.planId) ?? null : null,
      };
    })
    .filter((row): row is BusinessSummary => row !== null);
}

export async function getBusinessSubscription(businessId: string) {
  const { subscriptions, plans } = await collections();
  const subscription = await subscriptions.findOne({ businessId });
  const plan = subscription
    ? await plans.findOne({ _id: subscription.planId })
    : null;
  return { subscription, plan };
}
