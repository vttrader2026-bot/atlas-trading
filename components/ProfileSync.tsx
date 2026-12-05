"use client";
// ATLAS-GUIDE-v1: keeps the Personalize profile in step with the account, on any page. Renders nothing.
// When a signed-out visitor has already chosen an interest / experience and then signs in or registers, their choices are attached to the
// account no matter which page they land on. Never shows anything and never blocks anything.
import { useEffect } from "react";
import { useAuth } from "@clerk/nextjs";
import { syncProfile } from "@/lib/profileSync";

export default function ProfileSync() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  useEffect(() => {
    if (isLoaded && isSignedIn && userId) void syncProfile(userId);
  }, [isLoaded, isSignedIn, userId]);
  return null;
}
