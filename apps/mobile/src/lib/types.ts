import type { components } from '@mestni/api-contract';

type S = components['schemas'];

export type City = S['City'];
export type Cuisine = S['Cuisine'];
export type CuisineWithCount = S['CuisineWithCount'];
export type Score = S['Score'];
export type VenueSummary = S['VenueSummary'];
export type VenueDetail = S['VenueDetail'];
export type Review = S['Review'];
export type MyReview = S['MyReview'];
export type Me = S['Me'];
export type Session = S['Session'];
export type ReportReason = S['ReportReason'];
export type ApiLocale = S['Locale'];
export type RankedVenue = S['RankedVenue'];
export type ListVenue = S['ListVenue'];
export type UserList = S['List'];
export type ListKind = S['ListKind'];
export type Photo = S['Photo'];
export type VenuePhoto = S['VenuePhoto'];

// Venue owners and administration (stage 3)
export type Claim = S['Claim'];
export type ClaimStatus = S['ClaimStatus'];
export type ClaimProof = S['ClaimProof'];
export type OwnerReply = S['OwnerReply'];
export type VenueRef = S['VenueRef'];
export type HideReason = S['HideReason'];
export type AdminReport = S['AdminReport'];
export type AdminClaim = S['AdminClaim'];
export type ClaimDecision = S['ClaimDecision'];
export type ModerationAction = S['ModerationAction'];
