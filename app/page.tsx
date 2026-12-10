import type { Metadata } from "next";
import ClientHomePage from "./client-home-page";

export const metadata: Metadata = {
  title: "MainStreet Shield — Secure Your Business",
  description:
    "MainStreet Shield is a private lab console where companies define what to secure, humans run test workflows, and autonomous agents hunt bugs — all under your approval.",
};

export default function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  return <ClientHomePage searchParams={searchParams} />;
}
