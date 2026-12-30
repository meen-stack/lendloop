import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// The board is for members. Convex checks every call on its own as well;
// this only saves a signed out visitor a page of empty states.
const isBoard = createRouteMatcher(["/board(.*)"]);

export default clerkMiddleware(async (auth, req) => {
  if (isBoard(req)) await auth.protect();
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
