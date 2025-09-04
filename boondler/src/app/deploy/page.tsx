import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import DeployForm from "@/components/deploy/DeployForm";

export default function DeployPage() {
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Deploy</CardTitle>
        </CardHeader>
        <CardContent>
          <DeployForm />
        </CardContent>
      </Card>
    </div>
  );
}


