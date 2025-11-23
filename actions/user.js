// actions/user.js

"use server";

import { db } from "@/lib/prisma";
import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
// Assuming generateAIInsights is in actions/dashboard.js
import { generateAIInsights } from "./dashboard"; 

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
        let industryInsight = null;

        // 1. Check if an industry insight already exists for the chosen industry
        if (data.industry) {
          industryInsight = await tx.industryInsight.findUnique({
            where: {
              industry: data.industry,
            },
          });

          // 2. If insight doesn't exist, generate and create it
          if (!industryInsight) {
            // generateAIInsights must be working and using a correct model
            const insights = await generateAIInsights(data.industry); 

            industryInsight = await tx.industryInsight.create({
              data: {
                industry: data.industry,
                ...insights,
                // Set next update date (e.g., 7 days from now)
                nextUpdate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), 
              },
            });
          }
        }

        // 3. Update the user's profile information
        const updatedUser = await tx.user.update({
          where: {
            id: user.id, // Use the internal database ID
          },
          data: {
            experience: data.experience,
            bio: data.bio,
            skills: data.skills,
            // Connect to industry insight if it exists
            ...(industryInsight && {
              industryInsight: {
                connect: { id: industryInsight.id }
              }
            })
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
    // Query the user with the correct field
    const user = await db.user.findUnique({
      where: {
        clerkUserId: userId  // Use the actual userId from auth, not hardcoded
      },
      select: {
        id: true,
        bio: true,
        experience: true,
        skills: true,
        industryInsightId: true,
        industryInsight: {
          select: {
            industry: true
          }
        }
      }
    });

    if (!user) {
      throw new Error("User not found");
    }

    // Check if user has completed onboarding (has industry insight)
    return {
      isOnboarded: !!user.industryInsightId,
      user: {
        id: user.id,
        industry: user.industryInsight?.industry,
        bio: user.bio,
        experience: user.experience,
        skills: user.skills
      }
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