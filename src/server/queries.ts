import "server-only";

import { collections } from "@/lib/collections";
import type {
  BusinessDoc,
  MembershipDoc,
  PlanDoc,
  SubscriptionDoc,
  UserDoc,
} from "@/lib/types";

export interface AdminBusinessRow {
  business: BusinessDoc;
  subscription: SubscriptionDoc | null;
  plan: PlanDoc | null;
  owners: Pick<UserDoc, "_id" | "name" | "email">[];
  memberCount: number;
}

export async function listBusinessesWithDetails(): Promise<AdminBusinessRow[]> {
  const { businesses, memberships, subscriptions, plans, users } =
    await collections();

  const businessDocs = await businesses.find().sort({ createdAt: -1 }).toArray();
  if (businessDocs.length === 0) return [];

  const ids = businessDocs.map((business) => business._id);
  const [membershipDocs, subscriptionDocs] = await Promise.all([
    memberships.find({ businessId: { $in: ids } }).toArray(),
    subscriptions.find({ businessId: { $in: ids } }).toArray(),
  ]);

  const ownerMemberships = membershipDocs.filter((m) => m.role === "owner");
  const ownerDocs = ownerMemberships.length
    ? await users
        .find({ _id: { $in: ownerMemberships.map((m) => m.userId) } })
        .project<Pick<UserDoc, "_id" | "name" | "email">>({
          _id: 1,
          name: 1,
          email: 1,
        })
        .toArray()
    : [];

  const planDocs = subscriptionDocs.length
    ? await plans
        .find({ _id: { $in: subscriptionDocs.map((s) => s.planId) } })
        .toArray()
    : [];

  const ownerById = new Map(ownerDocs.map((owner) => [owner._id, owner]));
  const planById = new Map(planDocs.map((plan) => [plan._id, plan]));
  const subscriptionByBusiness = new Map(
    subscriptionDocs.map((subscription) => [subscription.businessId, subscription]),
  );

  return businessDocs.map((business) => {
    const businessMemberships = membershipDocs.filter(
      (m) => m.businessId === business._id,
    );
    const subscription = subscriptionByBusiness.get(business._id) ?? null;
    return {
      business,
      subscription,
      plan: subscription ? planById.get(subscription.planId) ?? null : null,
      owners: businessMemberships
        .filter((m) => m.role === "owner")
        .map((m) => ownerById.get(m.userId))
        .filter((owner): owner is Pick<UserDoc, "_id" | "name" | "email"> => Boolean(owner)),
      memberCount: businessMemberships.length,
    };
  });
}

export interface BusinessDetail {
  business: BusinessDoc;
  subscription: SubscriptionDoc | null;
  plan: PlanDoc | null;
  members: {
    membership: MembershipDoc;
    user: Pick<UserDoc, "_id" | "name" | "email" | "role" | "status">;
  }[];
}

export async function getBusinessDetail(
  businessId: string,
): Promise<BusinessDetail | null> {
  const { businesses, memberships, subscriptions, plans, users } =
    await collections();

  const business = await businesses.findOne({ _id: businessId });
  if (!business) return null;

  const [membershipDocs, subscription] = await Promise.all([
    memberships.find({ businessId }).sort({ createdAt: 1 }).toArray(),
    subscriptions.findOne({ businessId }),
  ]);

  const [memberUsers, plan] = await Promise.all([
    membershipDocs.length
      ? users
          .find({ _id: { $in: membershipDocs.map((m) => m.userId) } })
          .project<Pick<UserDoc, "_id" | "name" | "email" | "role" | "status">>({
            _id: 1,
            name: 1,
            email: 1,
            role: 1,
            status: 1,
          })
          .toArray()
      : Promise.resolve([]),
    subscription
      ? plans.findOne({ _id: subscription.planId })
      : Promise.resolve(null),
  ]);

  const userById = new Map(memberUsers.map((member) => [member._id, member]));

  return {
    business,
    subscription,
    plan,
    members: membershipDocs
      .map((membership) => {
        const user = userById.get(membership.userId);
        return user ? { membership, user } : null;
      })
      .filter((row): row is BusinessDetail["members"][number] => row !== null),
  };
}
