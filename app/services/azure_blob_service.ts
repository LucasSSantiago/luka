import env from '#start/env'
import { AzureCliCredential } from '@azure/identity'
import {
  BlobServiceClient,
  BlobSASPermissions,
  generateBlobSASQueryParameters,
  SASProtocol,
} from '@azure/storage-blob'
import type { ContainerClient, UserDelegationKey } from '@azure/storage-blob'

export default class AzureBlobService {
  private static client: BlobServiceClient
  private static readKey: Promise<UserDelegationKey> | undefined
  private static readKeyExpiresAt = 0

  private readonly blobServiceClient: BlobServiceClient
  private readonly containerClient: ContainerClient

  constructor() {
    AzureBlobService.client ??= new BlobServiceClient(
      env.get('AZURE_STORAGE_ACCOUNT_URL'),
      new AzureCliCredential()
    )
    this.blobServiceClient = AzureBlobService.client

    this.containerClient = this.blobServiceClient.getContainerClient(
      env.get('AZURE_STORAGE_CONTAINER')
    )
  }

  async getContainerProperties() {
    const properties = this.containerClient.getProperties()

    return properties
  }

  async generateUploadUrl(blobName: string) {
    const now = Date.now()
    const startsOn = new Date(now - 5 * 60 * 1000)
    const expiresOn = new Date(now + 15 * 60 * 1000)

    const delegationKey = await this.blobServiceClient.getUserDelegationKey(startsOn, expiresOn)

    const sas = generateBlobSASQueryParameters(
      {
        containerName: this.containerClient.containerName,
        blobName,
        permissions: BlobSASPermissions.parse('c'),
        protocol: SASProtocol.Https,
        startsOn,
        expiresOn,
      },
      delegationKey,
      this.blobServiceClient.accountName
    ).toString()

    const blobClient = this.containerClient.getBlockBlobClient(blobName)

    return {
      uploadUrl: `${blobClient.url}?${sas}`,
      expiresAt: expiresOn.toISOString(),
    }
  }

  async getBlobProperties(blobName: string) {
    const blobClient = this.containerClient.getBlobClient(blobName)

    const properties = await blobClient.getProperties()

    return {
      sizeBytes: properties.contentLength,
      contentType: properties.contentType,
    }
  }

  async uploadImage(blobName: string, image: Buffer) {
    await this.containerClient.getBlockBlobClient(blobName).uploadData(image, {
      blobHTTPHeaders: { blobContentType: 'image/webp', blobCacheControl: 'private, max-age=3600' },
    })
  }

  async deleteBlob(blobName: string) {
    await this.containerClient
      .getBlobClient(blobName)
      .deleteIfExists({ deleteSnapshots: 'include' })
  }

  async generateReadUrl(blobName: string) {
    const now = Date.now()
    const startsOn = new Date(now - 5 * 60 * 1000)
    if (
      !AzureBlobService.readKey ||
      AzureBlobService.readKeyExpiresAt < now + (2 * 60 + 5) * 60 * 1000
    ) {
      AzureBlobService.readKeyExpiresAt = now + 4 * 60 * 60 * 1000
      AzureBlobService.readKey = this.blobServiceClient
        .getUserDelegationKey(startsOn, new Date(AzureBlobService.readKeyExpiresAt))
        .catch((error) => {
          AzureBlobService.readKey = undefined
          throw error
        })
    }
    const expiresOn = new Date(now + 2 * 60 * 60 * 1000)
    const delegationKey = await AzureBlobService.readKey

    const sas = generateBlobSASQueryParameters(
      {
        containerName: this.containerClient.containerName,
        blobName,
        permissions: BlobSASPermissions.parse('r'),
        protocol: SASProtocol.Https,
        startsOn,
        expiresOn,
      },
      delegationKey,
      this.blobServiceClient.accountName
    ).toString()

    const blobClient = this.containerClient.getBlobClient(blobName)

    return `${blobClient.url}?${sas}`
  }
}
