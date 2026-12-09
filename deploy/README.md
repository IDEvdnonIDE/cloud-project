# Deploying Spoonful to GKE (copy-paste guide)

Run every command from the **repo root**. It assumes `gcloud`, `kubectl` and Docker
(with `buildx`) are installed.

> **Cost warning:** a running Autopilot cluster plus two external load balancers uses
> credits every hour. Run step 9 (clean up) as soon as you've recorded the demo.

## 0. Variables (set these in every new terminal)

```bash
export PROJECT_ID=your-gcp-project-id      # <- change this
export REGION=europe-west2
export REPO=spoonful
export TAG=v1
export CLUSTER=spoonful
export REGISTRY=$REGION-docker.pkg.dev/$PROJECT_ID/$REPO
```

Load the secrets from the (gitignored) `.env` into the shell. It needs `RECIPEAPI_KEY` and
the seven `VITE_FIREBASE_*` values:

```bash
set -a; source .env; set +a
```

## 1. Log in, select the project and enable the APIs

```bash
gcloud auth login
gcloud config set project $PROJECT_ID
gcloud services enable container.googleapis.com artifactregistry.googleapis.com compute.googleapis.com
```

## 2. Create the Artifact Registry repository

```bash
gcloud artifacts repositories create $REPO \
  --repository-format=docker --location=$REGION \
  --description="Spoonful container images"
gcloud auth configure-docker $REGION-docker.pkg.dev
```

## 3. Build and push the images

GKE nodes are `linux/amd64`. On an Apple Silicon Mac you **must** pass `--platform`,
otherwise the pods crash with `exec format error`.

```bash
docker buildx build --platform linux/amd64 -t $REGISTRY/api:$TAG --push -f server/Dockerfile .
```

```bash
docker buildx build --platform linux/amd64 -t $REGISTRY/frontend:$TAG --push \
  --build-arg VITE_FIREBASE_API_KEY="$VITE_FIREBASE_API_KEY" \
  --build-arg VITE_FIREBASE_AUTH_DOMAIN="$VITE_FIREBASE_AUTH_DOMAIN" \
  --build-arg VITE_FIREBASE_PROJECT_ID="$VITE_FIREBASE_PROJECT_ID" \
  --build-arg VITE_FIREBASE_STORAGE_BUCKET="$VITE_FIREBASE_STORAGE_BUCKET" \
  --build-arg VITE_FIREBASE_MESSAGING_SENDER_ID="$VITE_FIREBASE_MESSAGING_SENDER_ID" \
  --build-arg VITE_FIREBASE_APP_ID="$VITE_FIREBASE_APP_ID" \
  --build-arg VITE_FIREBASE_MEASUREMENT_ID="$VITE_FIREBASE_MEASUREMENT_ID" \
  .
```

Check that both images are in the registry:

```bash
gcloud artifacts docker images list $REGISTRY
```

## 4. Create a GKE Autopilot cluster (~5-10 minutes)

Autopilot manages the nodes for you: it adds nodes when the HPA creates pods that don't fit.

```bash
gcloud container clusters create-auto $CLUSTER --region=$REGION
```

```bash
gcloud components install gke-gcloud-auth-plugin   # once, if kubectl asks for it
gcloud container clusters get-credentials $CLUSTER --region=$REGION
kubectl get nodes
```

## 5. Create the Secret and ConfigMap

```bash
kubectl create secret generic spoonful-secrets \
  --from-literal=RECIPEAPI_KEY="$RECIPEAPI_KEY" \
  --from-file=FIREBASE_SERVICE_ACCOUNT_JSON=service-account.json   # the Firebase key file, never commit it
```

The internal recipe API also needs the (public) Firebase web config, same values as the frontend build:

```bash
kubectl create configmap spoonful-config \
  --from-literal=VITE_FIREBASE_PROJECT_ID="$VITE_FIREBASE_PROJECT_ID" \
  --from-literal=VITE_FIREBASE_API_KEY="$VITE_FIREBASE_API_KEY" \
  --from-literal=VITE_FIREBASE_AUTH_DOMAIN="$VITE_FIREBASE_AUTH_DOMAIN" \
  --from-literal=VITE_FIREBASE_STORAGE_BUCKET="$VITE_FIREBASE_STORAGE_BUCKET" \
  --from-literal=VITE_FIREBASE_MESSAGING_SENDER_ID="$VITE_FIREBASE_MESSAGING_SENDER_ID" \
  --from-literal=VITE_FIREBASE_APP_ID="$VITE_FIREBASE_APP_ID"
```

(Alternative: copy `k8s/secret.example.yaml` to `k8s/secret.yaml`, which is gitignored, fill it in, then `kubectl apply -f k8s/secret.yaml`.)

## 6. Deploy

`kubectl kustomize` collects the manifests listed in `k8s/kustomization.yaml`, `sed` fills
in the project id in the image names, and `kubectl apply` creates everything:

```bash
kubectl kustomize k8s | sed "s/PROJECT_ID/$PROJECT_ID/g" | kubectl apply -f -
```

If you pushed a tag other than `v1`, point the deployments at it:

```bash
kubectl set image deployment/api api=$REGISTRY/api:$TAG
kubectl set image deployment/frontend frontend=$REGISTRY/frontend:$TAG
```

Wait for the rollout:

```bash
kubectl rollout status deployment/api
kubectl rollout status deployment/frontend
```

## 7. Get the external IPs

`EXTERNAL-IP` shows `<pending>` for 1-2 minutes while Google creates the load balancers:

```bash
kubectl get svc -w
```

```bash
export API_IP=$(kubectl get svc api -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
export WEB_IP=$(kubectl get svc frontend -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
echo "Website: http://$WEB_IP   API: http://$API_IP/api/v1/whoami"
curl -s http://$API_IP/health
```

Then follow [`../DEMO.md`](../DEMO.md) to record the video.

## 8. Optional: HTTPS

### Option A: Google-managed certificate (trusted, needs a hostname)

```bash
gcloud compute addresses create spoonful-ip --global
export STATIC_IP=$(gcloud compute addresses describe spoonful-ip --global --format='value(address)')
export DOMAIN=$(echo $STATIC_IP | tr . -).sslip.io      # free DNS name that resolves to the IP
sed "s/DOMAIN/$DOMAIN/g" k8s/optional-https/ingress-managed-cert.yaml | kubectl apply -f -
echo "https://$DOMAIN"
```

The HTTP(S) load balancer takes about 5 minutes to come up, and the certificate takes 15-60 minutes.
Watch until `Certificate Status` reads `Active`:

```bash
kubectl describe managedcertificate spoonful-cert
```

If you own a real domain, create an A record pointing at `$STATIC_IP` and set `DOMAIN` to it instead.

### Option B: self-signed certificate (works immediately, browser warning)

```bash
openssl req -x509 -nodes -newkey rsa:2048 -days 30 -keyout tls.key -out tls.crt -subj "/CN=spoonful.local"
kubectl create secret tls spoonful-tls --cert=tls.crt --key=tls.key
rm tls.key tls.crt
kubectl apply -f k8s/optional-https/ingress-self-signed.yaml
kubectl get ingress spoonful -w        # wait for an ADDRESS (~5 min)
```

```bash
curl -k https://$(kubectl get ingress spoonful -o jsonpath='{.status.loadBalancer.ingress[0].ip}')/api/v1/whoami
```

## 9. Clean up (do this right after recording!)

Deleting the cluster also deletes the load balancers the Services created:

```bash
gcloud container clusters delete $CLUSTER --region=$REGION --quiet
```

If you did step 8A, release the static IP (it's billed while unused):

```bash
gcloud compute addresses delete spoonful-ip --global --quiet
```

Optionally delete the images too:

```bash
gcloud artifacts repositories delete $REPO --location=$REGION --quiet
```

Check that nothing billable is left:

```bash
gcloud container clusters list
gcloud compute forwarding-rules list
gcloud compute addresses list
```

## Troubleshooting

| Symptom | Likely cause / fix |
| --- | --- |
| Pod `CrashLoopBackOff`, logs say `exec format error` | Image was built for arm64. Rebuild with `--platform linux/amd64`. |
| Pod stuck `CreateContainerConfigError` | The Secret is missing. Do step 5. |
| `kubectl logs deploy/api` shows the recipe API rejecting requests | `RECIPEAPI_KEY` is wrong or empty in the Secret: `kubectl delete secret spoonful-secrets`, redo step 5, then `kubectl rollout restart deployment/api`. |
| `kubectl get hpa` shows `<unknown>/50%` | Metrics aren't ready yet; wait 1-2 minutes after the pods start. |
| Website loads but nothing from Firestore / login fails | Wrong or missing `VITE_FIREBASE_*` build args. Rebuild the frontend image (step 3). |
