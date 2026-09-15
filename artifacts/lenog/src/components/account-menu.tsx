import { Link } from "wouter";
import { useClerk, useUser } from "@clerk/react";
import { useQueryClient } from "@tanstack/react-query";
import { AppWindow, ChevronDown, KeyRound, LogOut, UserRound } from "lucide-react";
import { type Profile } from "@workspace/api-client-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase();

// The signed-in user's picture and name, opening their account pages and Log out. Sits on the green top bar.
export function AccountMenu({ profile }: { profile?: Profile }) {
  const { signOut } = useClerk();
  const { user } = useUser();
  const queryClient = useQueryClient();
  const name = profile?.fullName || user?.fullName || "Account";

  const logOut = async () => {
    queryClient.clear();
    await signOut({ redirectUrl: "/" });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-11 gap-2 px-2 text-white hover:bg-white/15 hover:text-white data-[state=open]:bg-white/15">
          <Avatar className="h-8 w-8 border border-white/50">
            {user?.hasImage && <AvatarImage src={user.imageUrl} alt="" />}
            <AvatarFallback className="bg-white text-xs font-semibold text-[#0D7259]">{initials(name)}</AvatarFallback>
          </Avatar>
          <span className="hidden max-w-[12rem] truncate sm:inline">{name}</span>
          <ChevronDown className="h-4 w-4 opacity-80" />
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
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={logOut} className="cursor-pointer gap-2 text-red-600 focus:text-red-600">
          <LogOut className="h-4 w-4" />Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
