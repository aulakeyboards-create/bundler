import { WalletsTable } from "@/components/wallets/WalletsTable";
import { WalletsManager } from "@/components/wallets/WalletsManager";

export default function WalletsPage() {
  return (
    <div className="space-y-6">
      <WalletsManager />
      <WalletsTable />
    </div>
  );
}


