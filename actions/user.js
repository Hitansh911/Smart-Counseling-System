// actions/user.js

"use server";

import { db } from "@/lib/prisma";
import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
// Assuming generateAIInsights is in actions/dashboard.js
import { generateAIInsights } from "./dashboard"; 
// You might also want to use Zod for validation, but is omitted here for simplicity

// ---
// ## 1. Update User Profile and Industry Insight
// ---

export async function updateUser(data) {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Unauthorized");
  }

  // Find the user to get their internal database ID
  const user = await db.user.findUnique({
    where: { clerkUserId: userId },
  });

  if (!user) {
    throw new Error("User not found");
  }

  try {
    // Start a transaction to handle both insight generation/creation and user update
    const result = await db.$transaction(
      async (tx) => {
        // 1. Check if an industry insight already exists for the chosen industry
        let industryInsight = await tx.industryInsight.findUnique({
          where: {
            industry: data.industry,
          },
        });

        // 2. If insight doesn't exist, generate and create it
        if (!industryInsight) {
          // generateAIInsights must be working and using a correct model (e.g., gemini-2.5-flash)
          const insights = await generateAIInsights(data.industry); 

          industryInsight = await db.industryInsight.create({
            data: {
              industry: data.industry,
              ...insights,
              // Set next update date (e.g., 7 days from now)
              nextUpdate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), 
            },
          });
        }

        // 3. Update the user's profile information
        const updatedUser = await tx.user.update({
          where: {
            id: user.id, // Use the internal database ID
          },
          data: {
            industry: data.industry,
            experience: data.experience,
            bio: data.bio,
            skills: data.skills,
          },
        });

        return { updatedUser, industryInsight };
      },
      {
        timeout: 10000, // Increased timeout (10s) for external AI API call latency
      }
    );

    // Invalidate the cache for the home/dashboard page to show updates
    revalidatePath("/");
    return { success: true, ...result };
  } catch (error) {
    // Log the detailed error message for server-side debugging
    console.error("Error updating user and industry:", error.message); 
    // Throw a generic, user-friendly error to the client
    throw new Error("Failed to update profile"); 
  }
}

// ---
// ## 2. Get User Onboarding Status
// ---

export async function getUserOnboardingStatus() {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Unauthorized");
  }

  try {
    // Efficiently query the user, selecting only the 'industry' field
    const user = await db.user.findUnique({
      where: {
        clerkUserId: userId,
      },
      select: {
        industry: true,
      },
    });

    if (!user) {
      throw new Error("User not found");
    }

    // Check if the 'industry' field has a value to determine onboarding status
    return {
      isOnboarded: !!user.industry,
    };
  } catch (error) {
    console.error("Error checking onboarding status:", error?.message || error);
    throw new Error(JSON.stringify({
      message: "Failed to check onboarding status",
      code: "ONBOARDING_STATUS_ERROR",
      details: error?.message || error
    }));
  }
}