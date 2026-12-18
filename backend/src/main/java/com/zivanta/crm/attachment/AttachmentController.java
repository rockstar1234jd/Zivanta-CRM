package com.zivanta.crm.attachment;

import com.zivanta.crm.attachment.AttachmentService.AttachmentDownload;
import com.zivanta.crm.attachment.AttachmentService.AttachmentDto;
import com.zivanta.crm.security.UserPrincipal;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/attachments")
public class AttachmentController {

    private final AttachmentService attachmentService;

    public AttachmentController(AttachmentService attachmentService) {
        this.attachmentService = attachmentService;
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public AttachmentDto upload(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) UUID id,
            @RequestParam String entityType,
            @RequestParam UUID entityId,
            @RequestParam("file") MultipartFile file
    ) {
        return attachmentService.upload(principal.getCompanyId(), principal.getUserId(), id, entityType, entityId, file);
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public List<AttachmentDto> list(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam String entityType,
            @RequestParam UUID entityId
    ) {
        return attachmentService.listForEntity(principal.getCompanyId(), entityType, entityId);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','SALES','OPERATIONS','ACCOUNTS')")
    public ResponseEntity<Resource> download(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id
    ) {
        AttachmentDownload dl = attachmentService.load(principal.getCompanyId(), id);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(dl.metadata().getMimeType()))
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.inline().filename(dl.metadata().getOriginalFilename()).build().toString())
                .body(dl.resource());
    }
}
