import { Link } from "wouter";
import { AppWindow, ChevronDown, KeyRound, UserRound } from "lucide-react";
import { type Profile } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// The signed-in user's own account pages, shown in the top bar of every signed-in screen.
export function AccountMenu({ profile }: { profile?: Profile }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="bg-white border-gray-300 text-gray-700 shadow-sm">
          <UserRound className="h-4 w-4" />
          Account
          <ChevronDown className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {profile && (
          <>
            <DropdownMenuLabel className="font-normal">
              <div className="truncate text-sm font-medium text-gray-900">{profile.fullName}</div>
              <div className="truncate text-xs text-muted-foreground">{profile.email}</div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem asChild className="cursor-pointer gap-2">
          <Link href="/account"><UserRound className="h-4 w-4" />Account profile</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="cursor-pointer gap-2">
          <Link href="/account/password"><KeyRound className="h-4 w-4" />Reset password</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="cursor-pointer gap-2">
          <Link href="/account/request-access"><AppWindow className="h-4 w-4" />Request access</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
