import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export default function Docs() {
  return (
    <div className="max-w-4xl space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">API Documentation</h1>
        <p className="text-muted-foreground">Reference for the AI Proxy Portal endpoints.</p>
      </div>

      <div className="space-y-12">
        <section className="space-y-4">
          <h2 className="text-2xl font-bold">Authentication</h2>
          <p className="text-muted-foreground">
            All API endpoints require a Bearer token provided in the Authorization header.
          </p>
          <div className="bg-muted p-4 rounded-md font-mono text-sm border">
            Authorization: Bearer YOUR_PROXY_API_KEY
          </div>
        </section>

        <section className="space-y-6">
          <div className="flex items-center gap-4 border-b pb-2">
            <Badge variant="outline" className="text-base py-1 border-primary text-primary">GET</Badge>
            <h3 className="text-xl font-bold font-mono">/api/v1/models</h3>
          </div>
          <p className="text-muted-foreground">
            Returns the list of available AI models supported by the proxy.
          </p>
          <Card className="bg-card border-border/50">
            <CardHeader className="py-4">
              <CardTitle className="text-sm">Example Request</CardTitle>
            </CardHeader>
            <CardContent>
              <pre className="p-4 rounded-md bg-muted text-sm font-mono overflow-x-auto">
{`curl http://localhost:3000/api/v1/models \\
  -H "Authorization: Bearer YOUR_PROXY_API_KEY"`}
              </pre>
            </CardContent>
          </Card>
        </section>

        <section className="space-y-6">
          <div className="flex items-center gap-4 border-b pb-2">
            <Badge variant="outline" className="text-base py-1 border-primary text-primary">POST</Badge>
            <h3 className="text-xl font-bold font-mono">/api/v1/chat/completions</h3>
          </div>
          <p className="text-muted-foreground">
            OpenAI-compatible chat completions endpoint. Supports streaming and tool calls.
          </p>
          <Card className="bg-card border-border/50">
            <CardHeader className="py-4">
              <CardTitle className="text-sm">Example Request</CardTitle>
            </CardHeader>
            <CardContent>
              <pre className="p-4 rounded-md bg-muted text-sm font-mono overflow-x-auto">
{`curl http://localhost:3000/api/v1/chat/completions \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer YOUR_PROXY_API_KEY" \\
  -d '{
    "model": "gpt-5-mini",
    "messages": [
      {"role": "user", "content": "Hello, world!"}
    ],
    "stream": true
  }'`}
              </pre>
            </CardContent>
          </Card>
        </section>

        <section className="space-y-6">
          <div className="flex items-center gap-4 border-b pb-2">
            <Badge variant="outline" className="text-base py-1 border-primary text-primary">POST</Badge>
            <h3 className="text-xl font-bold font-mono">/api/v1/messages</h3>
          </div>
          <p className="text-muted-foreground">
            Anthropic-compatible messages endpoint. Supports streaming and tool calls.
          </p>
          <Card className="bg-card border-border/50">
            <CardHeader className="py-4">
              <CardTitle className="text-sm">Example Request</CardTitle>
            </CardHeader>
            <CardContent>
              <pre className="p-4 rounded-md bg-muted text-sm font-mono overflow-x-auto">
{`curl http://localhost:3000/api/v1/messages \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer YOUR_PROXY_API_KEY" \\
  -H "anthropic-version: 2023-06-01" \\
  -d '{
    "model": "claude-haiku-4-5",
    "max_tokens": 1024,
    "messages": [
      {"role": "user", "content": "Hello, world!"}
    ]
  }'`}
              </pre>
            </CardContent>
          </Card>
        </section>
      </div>
    </div>
  );
}
