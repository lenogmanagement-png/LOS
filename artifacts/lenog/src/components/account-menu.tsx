import { Link } from "wouter";
import { useClerk, useUser } from "@clerk/react";
import { useQueryClient } from "@tanstack/react-query";
import { AppWindow, ChevronDown, KeyRound, LogOut, Megaphone, Smartphone, UserRound } from "lucide-react";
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
import { initials } from "@/lib/initials";
import { isInstalledApp } from "@/lib/phone-app";
import { canManageAnnouncements } from "@/lib/roles";

// The signed-in user's picture, opening their account pages and Log out.
// `rail` is the slim sidebar's version, named My space.
export function AccountMenu({ profile, rail = false }: { profile?: Profile; rail?: boolean }) {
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
        {rail ? (
          <button type="button" data-tour="account-menu" aria-label="My space, account menu"
            className="portal-sidebar-link flex min-h-18 w-full flex-col items-center justify-center gap-1.5 px-1 py-2 text-xs font-medium transition-colors">
            <Avatar className="size-9 border-2 border-white/80">
              {user?.hasImage && <AvatarImage src={user.imageUrl} alt="" />}
              <AvatarFallback className="bg-[#6de1ba] text-[13px] font-extrabold text-[#071a18]">{initials(name)}</AvatarFallback>
            </Avatar>
            <span>My space</span>
          </button>
        ) : (
        <Button variant="ghost" data-tour="account-menu" aria-label="Account menu" className="h-8 gap-1.5 rounded-md px-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground data-[state=open]:bg-muted sm:px-2">
          <Avatar className="size-6">
            {user?.hasImage && <AvatarImage src={user.imageUrl} alt="" />}
            <AvatarFallback className="bg-primary/10 text-[10px] font-semibold text-primary">{initials(name)}</AvatarFallback>
          </Avatar>
          <span className="hidden max-w-[12rem] truncate sm:inline">{name}</span>
          <ChevronDown className="size-3.5 opacity-80 transition-transform duration-200 in-data-[state=open]:rotate-180" aria-hidden />
        </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent side={rail ? "right" : "bottom"} align={rail ? "start" : "end"} sideOffset={8} className="w-64 rounded-xl p-1.5 shadow-[0_16px_40px_-12px_rgb(16_24_40/0.25)]">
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
        {canManageAnnouncements(profile) && (
          <DropdownMenuItem asChild className="cursor-pointer gap-2">
            <Link href="/manage/announcements"><Megaphone className="h-4 w-4" />Manage announcements</Link>
          </DropdownMenuItem>
        )}
        {!isInstalledApp() && (
          <DropdownMenuItem asChild className="cursor-pointer gap-2">
            <Link href="/phone-app"><Smartphone className="h-4 w-4" />Get the phone app</Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={logOut} className="cursor-pointer gap-2 text-red-600 focus:text-red-600">
          <LogOut className="h-4 w-4" />Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
