import { clerkMiddleware } from '@clerk/nextjs/server';
import { NextResponse } from "next/server";

// Utility to match routes based on patterns
function createRouteMatcher(patterns) {
  const regexes = patterns.map((pattern) => new RegExp(`^${pattern}$`));
  return (req) => {
    const url = typeof req === 'string' ? req : req.nextUrl?.pathname || req.url || '';
    return regexes.some((regex) => regex.test(url));
  };
}

const isProtectedRoute = createRouteMatcher([
  "/dashboard(.*)",
  "/resume(.*)",
  "/interview(.*)",
  "/ai-cover-letter(.*)",
  "/onboarding(.*)",
]);

export default clerkMiddleware(async (auth, req) => {
  const { userId } = await auth();

  if (!userId && isProtectedRoute(req)) {
    const { redirectToSignIn } = await auth();
    return redirectToSignIn();
  }

  return NextResponse.next();
});


export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    // Always run for API routes
    '/(api|trpc)(.*)',
  ],
};