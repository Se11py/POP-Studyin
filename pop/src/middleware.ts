import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isPublicRoute = createRouteMatcher(["/", "/landing", "/install", "/sign-in(.*)", "/sign-up(.*)", "/learn(.*)", "/api/(.*)", "/classes(.*)", "/discussion(.*)", "/dictionary(.*)", "/flashcards(.*)", "/interactives(.*)", "/physics-rush(.*)", "/pathways(.*)", "/hall-of-fame(.*)", "/resources(.*)", "/ops(.*)", "/arena(.*)"]);

export default clerkMiddleware(async (auth, request) => {
  if (!isPublicRoute(request)) {
    await auth.protect();
  }
});

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    // Always run for API routes
    '/(api|trpc)(.*)'
  ],
};
