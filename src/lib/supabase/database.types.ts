
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "articles": {
                  Row: {
                    "author_id": string | null,"body_md": string,"cover_path": string | null,"created_at": string,"excerpt": string | null,"id": string,"published_at": string | null,"slug": string,"status": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"body_md": string,"cover_path"?: string | null,"created_at"?: string,"excerpt"?: string | null,"id"?: string,"published_at"?: string | null,"slug": string,"status"?: string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "author_id"?: string | null,"body_md"?: string,"cover_path"?: string | null,"created_at"?: string,"excerpt"?: string | null,"id"?: string,"published_at"?: string | null,"slug"?: string,"status"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "articles_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"after": Json | null,"at": string,"before": Json | null,"db_user": string,"id": number,"reason": string | null,"target_id": string | null,"target_table": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"after"?: Json | null,"at"?: string,"before"?: Json | null,"db_user"?: string,"id"?: never,"reason"?: string | null,"target_id"?: string | null,"target_table": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"after"?: Json | null,"at"?: string,"before"?: Json | null,"db_user"?: string,"id"?: never,"reason"?: string | null,"target_id"?: string | null,"target_table"?: string
                  }
                  Relationships: [
                    
                  ]
                },"cities": {
                  Row: {
                    "district": string | null,"name": string,"slug": string,"sort": number
                  }
                  ComputedFields: never
                  Insert: {
                    "district"?: string | null,"name": string,"slug": string,"sort"?: number
                  }
                  Update: {
                    "district"?: string | null,"name"?: string,"slug"?: string,"sort"?: number
                  }
                  Relationships: [
                    
                  ]
                },"comments": {
                  Row: {
                    "author_id": string | null,"body": string | null,"created_at": string,"deleted_at": string | null,"event_id": string,"hidden": boolean,"hidden_at": string | null,"hidden_by": string | null,"id": string,"parent_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"body"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"event_id": string,"hidden"?: boolean,"hidden_at"?: string | null,"hidden_by"?: string | null,"id"?: string,"parent_id"?: string | null
                  }
                  Update: {
                    "author_id"?: string | null,"body"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"event_id"?: string,"hidden"?: boolean,"hidden_at"?: string | null,"hidden_by"?: string | null,"id"?: string,"parent_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "comments_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_hidden_by_fkey"
      columns: ["hidden_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "comments"
      referencedColumns: ["id"]
    }
                  ]
                },"event_faq": {
                  Row: {
                    "answer": string | null,"created_at": string,"event_id": string,"id": string,"kind": string,"question": string,"sort": number
                  }
                  ComputedFields: never
                  Insert: {
                    "answer"?: string | null,"created_at"?: string,"event_id": string,"id"?: string,"kind": string,"question": string,"sort"?: number
                  }
                  Update: {
                    "answer"?: string | null,"created_at"?: string,"event_id"?: string,"id"?: string,"kind"?: string,"question"?: string,"sort"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_faq_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"event_orgs": {
                  Row: {
                    "booth": string | null,"created_at": string,"event_id": string,"id": string,"kind": string,"link_url": string | null,"logo_path": string | null,"name": string,"slot_starts_at": string | null,"sort": number,"tier_label": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "booth"?: string | null,"created_at"?: string,"event_id": string,"id"?: string,"kind": string,"link_url"?: string | null,"logo_path"?: string | null,"name": string,"slot_starts_at"?: string | null,"sort"?: number,"tier_label"?: string | null
                  }
                  Update: {
                    "booth"?: string | null,"created_at"?: string,"event_id"?: string,"id"?: string,"kind"?: string,"link_url"?: string | null,"logo_path"?: string | null,"name"?: string,"slot_starts_at"?: string | null,"sort"?: number,"tier_label"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_orgs_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"event_people": {
                  Row: {
                    "created_at": string,"event_id": string,"id": string,"link_url": string | null,"name": string,"photo_path": string | null,"role": string,"sort": number,"title": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"id"?: string,"link_url"?: string | null,"name": string,"photo_path"?: string | null,"role": string,"sort"?: number,"title"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"id"?: string,"link_url"?: string | null,"name"?: string,"photo_path"?: string | null,"role"?: string,"sort"?: number,"title"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_people_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"event_prizes": {
                  Row: {
                    "amount_lkr": number | null,"created_at": string,"description": string | null,"event_id": string,"id": string,"place_label": string,"sort": number
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_lkr"?: number | null,"created_at"?: string,"description"?: string | null,"event_id": string,"id"?: string,"place_label": string,"sort"?: number
                  }
                  Update: {
                    "amount_lkr"?: number | null,"created_at"?: string,"description"?: string | null,"event_id"?: string,"id"?: string,"place_label"?: string,"sort"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_prizes_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"event_review": {
                  Row: {
                    "admin_note": string | null,"event_id": string,"previous_snapshot": Json | null,"rejection_reason": string | null,"submitter_note": string | null,"unpublish_reason": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "admin_note"?: string | null,"event_id": string,"previous_snapshot"?: Json | null,"rejection_reason"?: string | null,"submitter_note"?: string | null,"unpublish_reason"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "admin_note"?: string | null,"event_id"?: string,"previous_snapshot"?: Json | null,"rejection_reason"?: string | null,"submitter_note"?: string | null,"unpublish_reason"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_review_event_id_fkey"
      columns: ["event_id"]
isOneToOne: true
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"event_schedule": {
                  Row: {
                    "created_at": string,"description": string | null,"ends_at": string | null,"event_id": string,"id": string,"person_ids": (string)[],"sort": number,"starts_at": string,"title": string,"track": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string | null,"ends_at"?: string | null,"event_id": string,"id"?: string,"person_ids"?: (string)[],"sort"?: number,"starts_at": string,"title": string,"track"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"description"?: string | null,"ends_at"?: string | null,"event_id"?: string,"id"?: string,"person_ids"?: (string)[],"sort"?: number,"starts_at"?: string,"title"?: string,"track"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_schedule_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"event_subtypes": {
                  Row: {
                    "details_schema": NonNullable<Json>,"name": string,"slug": string,"sort": number,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "details_schema"?: NonNullable<Json>,"name": string,"slug": string,"sort"?: number,"type": string
                  }
                  Update: {
                    "details_schema"?: NonNullable<Json>,"name"?: string,"slug"?: string,"sort"?: number,"type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_subtypes_type_fkey"
      columns: ["type"]
isOneToOne: false
      referencedRelation: "event_types"
      referencedColumns: ["slug"]
    }
                  ]
                },"event_types": {
                  Row: {
                    "details_schema": NonNullable<Json>,"name": string,"schema_org_type": string,"section_labels": NonNullable<Json>,"sections": (string)[],"slug": string,"sort": number
                  }
                  ComputedFields: never
                  Insert: {
                    "details_schema"?: NonNullable<Json>,"name": string,"schema_org_type"?: string,"section_labels"?: NonNullable<Json>,"sections"?: (string)[],"slug": string,"sort"?: number
                  }
                  Update: {
                    "details_schema"?: NonNullable<Json>,"name"?: string,"schema_org_type"?: string,"section_labels"?: NonNullable<Json>,"sections"?: (string)[],"slug"?: string,"sort"?: number
                  }
                  Relationships: [
                    
                  ]
                },"events": {
                  Row: {
                    "address": string | null,"approved_at": string | null,"approved_by": string | null,"auto_approved": boolean,"cancelled_at": string | null,"capacity": number | null,"city": string | null,"cover_path": string | null,"created_at": string,"created_by": string | null,"description_md": string | null,"details": NonNullable<Json>,"ends_at": string,"host_institution_id": string | null,"host_page_id": string | null,"host_page_suggestion": string | null,"id": string,"mode": string,"online_url": string | null,"photo_album_url": string | null,"previous_mode": string | null,"previous_starts_at": string | null,"price_lkr": number | null,"registration_mode": string,"registration_url": string | null,"removed_at": string | null,"search": unknown,"slug": string,"starts_at": string,"status": string,"submitted_by": string | null,"subtype": string | null,"summary": string,"tags": (string)[],"title": string,"topics": (string)[],"type": string,"updated_at": string,"venue_name": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"approved_at"?: string | null,"approved_by"?: string | null,"auto_approved"?: boolean,"cancelled_at"?: string | null,"capacity"?: number | null,"city"?: string | null,"cover_path"?: string | null,"created_at"?: string,"created_by"?: string | null,"description_md"?: string | null,"details"?: NonNullable<Json>,"ends_at": string,"host_institution_id"?: string | null,"host_page_id"?: string | null,"host_page_suggestion"?: string | null,"id"?: string,"mode": string,"online_url"?: string | null,"photo_album_url"?: string | null,"previous_mode"?: string | null,"previous_starts_at"?: string | null,"price_lkr"?: number | null,"registration_mode": string,"registration_url"?: string | null,"removed_at"?: string | null,"search"?: never,"slug": string,"starts_at": string,"status"?: string,"submitted_by"?: string | null,"subtype"?: string | null,"summary": string,"tags"?: (string)[],"title": string,"topics": (string)[],"type": string,"updated_at"?: string,"venue_name"?: string | null
                  }
                  Update: {
                    "address"?: string | null,"approved_at"?: string | null,"approved_by"?: string | null,"auto_approved"?: boolean,"cancelled_at"?: string | null,"capacity"?: number | null,"city"?: string | null,"cover_path"?: string | null,"created_at"?: string,"created_by"?: string | null,"description_md"?: string | null,"details"?: NonNullable<Json>,"ends_at"?: string,"host_institution_id"?: string | null,"host_page_id"?: string | null,"host_page_suggestion"?: string | null,"id"?: string,"mode"?: string,"online_url"?: string | null,"photo_album_url"?: string | null,"previous_mode"?: string | null,"previous_starts_at"?: string | null,"price_lkr"?: number | null,"registration_mode"?: string,"registration_url"?: string | null,"removed_at"?: string | null,"search"?: never,"slug"?: string,"starts_at"?: string,"status"?: string,"submitted_by"?: string | null,"subtype"?: string | null,"summary"?: string,"tags"?: (string)[],"title"?: string,"topics"?: (string)[],"type"?: string,"updated_at"?: string,"venue_name"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_city_fkey"
      columns: ["city"]
isOneToOne: false
      referencedRelation: "cities"
      referencedColumns: ["slug"]
    },{
      foreignKeyName: "events_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_host_institution_id_fkey"
      columns: ["host_institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_host_page_id_fkey"
      columns: ["host_page_id"]
isOneToOne: false
      referencedRelation: "pages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_submitted_by_fkey"
      columns: ["submitted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_subtype_fk"
      columns: ["type","subtype"]
isOneToOne: false
      referencedRelation: "event_subtypes"
      referencedColumns: ["type","slug"]
    },{
      foreignKeyName: "events_type_fkey"
      columns: ["type"]
isOneToOne: false
      referencedRelation: "event_types"
      referencedColumns: ["slug"]
    }
                  ]
                },"institution_requests": {
                  Row: {
                    "created_at": string,"id": string,"institution_id": string | null,"name": string,"resolved_at": string | null,"resolved_by": string | null,"status": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"institution_id"?: string | null,"name": string,"resolved_at"?: string | null,"resolved_by"?: string | null,"status"?: string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"institution_id"?: string | null,"name"?: string,"resolved_at"?: string | null,"resolved_by"?: string | null,"status"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "institution_requests_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "institution_requests_resolved_by_fkey"
      columns: ["resolved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "institution_requests_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"institutions": {
                  Row: {
                    "city": string | null,"created_at": string,"id": string,"kind": string,"name": string,"short_name": string | null,"slug": string,"updated_at": string,"website": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "city"?: string | null,"created_at"?: string,"id"?: string,"kind": string,"name": string,"short_name"?: string | null,"slug": string,"updated_at"?: string,"website"?: string | null
                  }
                  Update: {
                    "city"?: string | null,"created_at"?: string,"id"?: string,"kind"?: string,"name"?: string,"short_name"?: string | null,"slug"?: string,"updated_at"?: string,"website"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "institutions_city_fkey"
      columns: ["city"]
isOneToOne: false
      referencedRelation: "cities"
      referencedColumns: ["slug"]
    }
                  ]
                },"landing_copy": {
                  Row: {
                    "facet": string,"intro_md": string,"key": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "facet": string,"intro_md": string,"key": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "facet"?: string,"intro_md"?: string,"key"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"organiser_requests": {
                  Row: {
                    "created_at": string,"decline_reason": string | null,"id": string,"link": string | null,"org_name": string,"org_role": string,"resolved_at": string | null,"resolved_by": string | null,"status": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"decline_reason"?: string | null,"id"?: string,"link"?: string | null,"org_name": string,"org_role": string,"resolved_at"?: string | null,"resolved_by"?: string | null,"status"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"decline_reason"?: string | null,"id"?: string,"link"?: string | null,"org_name"?: string,"org_role"?: string,"resolved_at"?: string | null,"resolved_by"?: string | null,"status"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "organiser_requests_resolved_by_fkey"
      columns: ["resolved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "organiser_requests_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"ownership_transfers": {
                  Row: {
                    "assisted": boolean,"created_at": string,"expires_at": string,"from_user": string | null,"id": string,"reason": string | null,"resolved_at": string | null,"started_by": string | null,"status": string,"target_id": string,"target_label": string | null,"target_type": string,"to_user": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assisted"?: boolean,"created_at"?: string,"expires_at"?: string,"from_user"?: string | null,"id"?: string,"reason"?: string | null,"resolved_at"?: string | null,"started_by"?: string | null,"status"?: string,"target_id": string,"target_label"?: string | null,"target_type": string,"to_user": string
                  }
                  Update: {
                    "assisted"?: boolean,"created_at"?: string,"expires_at"?: string,"from_user"?: string | null,"id"?: string,"reason"?: string | null,"resolved_at"?: string | null,"started_by"?: string | null,"status"?: string,"target_id"?: string,"target_label"?: string | null,"target_type"?: string,"to_user"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ownership_transfers_from_user_fkey"
      columns: ["from_user"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ownership_transfers_started_by_fkey"
      columns: ["started_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ownership_transfers_to_user_fkey"
      columns: ["to_user"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"page_follows": {
                  Row: {
                    "created_at": string,"page_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"page_id": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"page_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "page_follows_page_id_fkey"
      columns: ["page_id"]
isOneToOne: false
      referencedRelation: "pages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "page_follows_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"page_members": {
                  Row: {
                    "added_by": string | null,"created_at": string,"page_id": string,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_by"?: string | null,"created_at"?: string,"page_id": string,"role": string,"user_id": string
                  }
                  Update: {
                    "added_by"?: string | null,"created_at"?: string,"page_id"?: string,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "page_members_added_by_fkey"
      columns: ["added_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "page_members_page_id_fkey"
      columns: ["page_id"]
isOneToOne: false
      referencedRelation: "pages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "page_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"page_review": {
                  Row: {
                    "page_id": string,"previous_snapshot": Json | null,"rejection_reason": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "page_id": string,"previous_snapshot"?: Json | null,"rejection_reason"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "page_id"?: string,"previous_snapshot"?: Json | null,"rejection_reason"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "page_review_page_id_fkey"
      columns: ["page_id"]
isOneToOne: true
      referencedRelation: "pages"
      referencedColumns: ["id"]
    }
                  ]
                },"pages": {
                  Row: {
                    "approved_at": string | null,"approved_by": string | null,"banner_path": string | null,"city": string | null,"contact_email": string | null,"created_at": string,"created_by": string | null,"description": string,"handle": string,"id": string,"institution_id": string | null,"links": NonNullable<Json>,"logo_path": string | null,"name": string,"reconfirm_verification": boolean,"status": string,"type": string,"updated_at": string,"verified": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"banner_path"?: string | null,"city"?: string | null,"contact_email"?: string | null,"created_at"?: string,"created_by"?: string | null,"description": string,"handle": string,"id"?: string,"institution_id"?: string | null,"links"?: NonNullable<Json>,"logo_path"?: string | null,"name": string,"reconfirm_verification"?: boolean,"status"?: string,"type": string,"updated_at"?: string,"verified"?: boolean
                  }
                  Update: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"banner_path"?: string | null,"city"?: string | null,"contact_email"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string,"handle"?: string,"id"?: string,"institution_id"?: string | null,"links"?: NonNullable<Json>,"logo_path"?: string | null,"name"?: string,"reconfirm_verification"?: boolean,"status"?: string,"type"?: string,"updated_at"?: string,"verified"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "pages_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pages_city_fkey"
      columns: ["city"]
isOneToOne: false
      referencedRelation: "cities"
      referencedColumns: ["slug"]
    },{
      foreignKeyName: "pages_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pages_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"profile_private": {
                  Row: {
                    "city": string | null,"institution_id": string | null,"institution_seen_at": string | null,"interests": (string)[],"show_going": boolean,"show_institution": boolean,"show_interested": boolean,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "city"?: string | null,"institution_id"?: string | null,"institution_seen_at"?: string | null,"interests"?: (string)[],"show_going"?: boolean,"show_institution"?: boolean,"show_interested"?: boolean,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "city"?: string | null,"institution_id"?: string | null,"institution_seen_at"?: string | null,"interests"?: (string)[],"show_going"?: boolean,"show_institution"?: boolean,"show_interested"?: boolean,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profile_private_city_fkey"
      columns: ["city"]
isOneToOne: false
      referencedRelation: "cities"
      referencedColumns: ["slug"]
    },{
      foreignKeyName: "profile_private_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "profile_private_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "age_confirmed_at": string | null,"avatar_url": string | null,"bio": string | null,"created_at": string,"deleted_at": string | null,"display_name": string,"handle": string,"handle_changed_at": string | null,"id": string,"links": NonNullable<Json>,"onboarded_at": string | null,"organisation": string | null,"role": string | null,"updated_at": string,"verified": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "age_confirmed_at"?: string | null,"avatar_url"?: string | null,"bio"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"display_name": string,"handle": string,"handle_changed_at"?: string | null,"id": string,"links"?: NonNullable<Json>,"onboarded_at"?: string | null,"organisation"?: string | null,"role"?: string | null,"updated_at"?: string,"verified"?: boolean
                  }
                  Update: {
                    "age_confirmed_at"?: string | null,"avatar_url"?: string | null,"bio"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"display_name"?: string,"handle"?: string,"handle_changed_at"?: string | null,"id"?: string,"links"?: NonNullable<Json>,"onboarded_at"?: string | null,"organisation"?: string | null,"role"?: string | null,"updated_at"?: string,"verified"?: boolean
                  }
                  Relationships: [
                    
                  ]
                },"reactions": {
                  Row: {
                    "created_at": string,"event_id": string,"kind": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"kind": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"kind"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reactions_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reactions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"reports": {
                  Row: {
                    "created_at": string,"id": string,"note": string | null,"priority": string,"reason": string,"reporter_id": string,"resolved_at": string | null,"resolved_by": string | null,"status": string,"target_id": string,"target_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"note"?: string | null,"priority"?: string,"reason": string,"reporter_id"?: string,"resolved_at"?: string | null,"resolved_by"?: string | null,"status"?: string,"target_id": string,"target_type": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"note"?: string | null,"priority"?: string,"reason"?: string,"reporter_id"?: string,"resolved_at"?: string | null,"resolved_by"?: string | null,"status"?: string,"target_id"?: string,"target_type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reports_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_resolved_by_fkey"
      columns: ["resolved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"series_editions": {
                  Row: {
                    "cover_path": string | null,"created_at": string,"created_by": string | null,"event_id": string | null,"held_on": string | null,"highlight": string | null,"id": string,"page_id": string,"photo_album_url": string | null,"recap_url": string | null,"reviewed_at": string | null,"stats": NonNullable<Json>,"status": string,"story": string | null,"title": string,"updated_at": string,"year": number
                  }
                  ComputedFields: never
                  Insert: {
                    "cover_path"?: string | null,"created_at"?: string,"created_by"?: string | null,"event_id"?: string | null,"held_on"?: string | null,"highlight"?: string | null,"id"?: string,"page_id": string,"photo_album_url"?: string | null,"recap_url"?: string | null,"reviewed_at"?: string | null,"stats"?: NonNullable<Json>,"status"?: string,"story"?: string | null,"title": string,"updated_at"?: string,"year": number
                  }
                  Update: {
                    "cover_path"?: string | null,"created_at"?: string,"created_by"?: string | null,"event_id"?: string | null,"held_on"?: string | null,"highlight"?: string | null,"id"?: string,"page_id"?: string,"photo_album_url"?: string | null,"recap_url"?: string | null,"reviewed_at"?: string | null,"stats"?: NonNullable<Json>,"status"?: string,"story"?: string | null,"title"?: string,"updated_at"?: string,"year"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "series_editions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "series_editions_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "series_editions_page_id_fkey"
      columns: ["page_id"]
isOneToOne: false
      referencedRelation: "pages"
      referencedColumns: ["id"]
    }
                  ]
                },"slug_redirects": {
                  Row: {
                    "created_at": string,"new_path": string,"old_path": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"new_path": string,"old_path": string
                  }
                  Update: {
                    "created_at"?: string,"new_path"?: string,"old_path"?: string
                  }
                  Relationships: [
                    
                  ]
                },"topics": {
                  Row: {
                    "name": string,"slug": string,"sort": number
                  }
                  ComputedFields: never
                  Insert: {
                    "name": string,"slug": string,"sort"?: number
                  }
                  Update: {
                    "name"?: string,"slug"?: string,"sort"?: number
                  }
                  Relationships: [
                    
                  ]
                },"user_roles": {
                  Row: {
                    "granted_at": string,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "granted_at"?: string,"role": string,"user_id": string
                  }
                  Update: {
                    "granted_at"?: string,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "add_page_member":
{ Args: { "p_handle": string,"p_page_id": string,"p_role"?: string }; Returns: string
                           },
"admin_list_events":
{ Args: { "p_status"?: string }; Returns: {
              "event": Database["public"]['Tables']["events"]['Row'],"host_institution_name": string,"host_page_name": string,"is_resubmission": boolean,"possible_duplicate": boolean,"previous_snapshot": Json,"submitter_handle": string,"submitter_note": string
            }[]
                           },
"admin_list_organiser_requests":
{ Args: { "p_status"?: string }; Returns: {
              "created_at": string,"decline_reason": string,"display_name": string,"handle": string,"id": string,"link": string,"org_name": string,"org_role": string,"resolved_at": string,"status": string,"user_id": string
            }[]
                           },
"admin_list_organisers":
{ Args: Record<PropertyKey, never>; Returns: {
              "display_name": string,"granted_at": string,"handle": string,"user_id": string
            }[]
                           },
"admin_list_pages":
{ Args: { "p_status"?: string }; Returns: {
              "owner_handle": string,"page": Database["public"]['Tables']["pages"]['Row']
            }[]
                           },
"admin_reassign_page_owner":
{ Args: { "p_from_user": string,"p_page_id": string,"p_reason": string,"p_to_user": string }; Returns: string
                           },
"admin_transfer":
{ Args: { "p_reason": string,"p_target_id": string,"p_target_type": string,"p_to_user": string }; Returns: string
                           },
"approve_event":
{ Args: { "p_event_id": string }; Returns: undefined
                           },
"approve_page":
{ Args: { "p_page_id": string }; Returns: undefined
                           },
"can_moderate_event_comments":
{ Args: { "p_event_id": string }; Returns: boolean
                           },
"cancel_event":
{ Args: { "p_event_id": string }; Returns: undefined
                           },
"cancel_transfer":
{ Args: { "p_transfer_id": string }; Returns: undefined
                           },
"delete_comment":
{ Args: { "p_comment_id": string }; Returns: undefined
                           },
"delete_my_account":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"event_reaction_counts":
{ Args: { "p_event_ids": (string)[] }; Returns: {
              "event_id": string,"going": number,"interested": number
            }[]
                           },
"event_route_status":
{ Args: { "p_slug": string }; Returns: string
                           },
"get_admin_note":
{ Args: { "p_event_id": string }; Returns: string
                           },
"get_article_body":
{ Args: { "p_slug": string }; Returns: string
                           },
"get_public_profile":
{ Args: { "p_handle": string }; Returns: Json
                           },
"get_submitter_contact":
{ Args: { "p_event_id": string }; Returns: string
                           },
"hide_comment":
{ Args: { "p_comment_id": string }; Returns: undefined
                           },
"institution_feed":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"is_current_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"link_page_institution":
{ Args: { "p_institution_id": string,"p_page_id": string }; Returns: undefined
                           },
"list_comments":
{ Args: { "p_event_id": string }; Returns: {
              "author_avatar_url": string,"author_deleted": boolean,"author_display_name": string,"author_handle": string,"author_id": string,"body": string,"created_at": string,"deleted": boolean,"hidden": boolean,"id": string,"is_admin": boolean,"is_organiser": boolean,"parent_id": string
            }[]
                           },
"list_page_members":
{ Args: { "p_page_id": string }; Returns: {
              "created_at": string,"display_name": string,"handle": string,"role": string,"user_id": string
            }[]
                           },
"mark_institution_seen":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"merge_institution":
{ Args: { "p_from": string,"p_to": string }; Returns: undefined
                           },
"merge_page":
{ Args: { "p_from": string,"p_to": string }; Returns: undefined
                           },
"my_pages":
{ Args: Record<PropertyKey, never>; Returns: {
              "approved_at": string | null,
"approved_by": string | null,
"banner_path": string | null,
"city": string | null,
"contact_email": string | null,
"created_at": string,
"created_by": string | null,
"description": string,
"handle": string,
"id": string,
"institution_id": string | null,
"links": NonNullable<Json>,
"logo_path": string | null,
"name": string,
"reconfirm_verification": boolean,
"status": string,
"type": string,
"updated_at": string,
"verified": boolean
            }[]
                          SetofOptions: {
        from: "*"
        to: "pages"
        isOneToOne: false
        isSetofReturn: true
      } },
"my_publishing_rights":
{ Args: Record<PropertyKey, never>; Returns: {
              "is_admin": boolean,"is_organiser": boolean
            }[]
                           },
"page_follower_counts":
{ Args: { "p_page_ids": (string)[] }; Returns: {
              "followers": number,"page_id": string
            }[]
                           },
"possible_duplicates":
{ Args: { "p_event_id": string }; Returns: {
              "event_id": string,"similarity": number,"slug": string,"status": string,"title": string
            }[]
                           },
"published_without_review":
{ Args: { "p_days"?: number }; Returns: {
              "action": string,"actor_id": string,"after": Json,"at": string,"audit_id": number,"before": Json,"event_id": string,"registration_url": string,"slug": string,"status": string,"title": string,"trusted": boolean
            }[]
                           },
"reject_event":
{ Args: { "p_event_id": string,"p_reason": string }; Returns: undefined
                           },
"reject_page":
{ Args: { "p_page_id": string,"p_reason": string }; Returns: undefined
                           },
"remove_page_member":
{ Args: { "p_page_id": string,"p_user_id": string }; Returns: undefined
                           },
"request_organiser":
{ Args: { "p_link"?: string,"p_org_name": string,"p_org_role": string }; Returns: string
                           },
"resolve_institution_request":
{ Args: { "p_action": string,"p_institution_id"?: string,"p_request_id": string }; Returns: string
                           },
"resolve_organiser_request":
{ Args: { "p_action": string,"p_reason"?: string,"p_request_id": string }; Returns: undefined
                           },
"resolve_report":
{ Args: { "p_action": string,"p_target_id": string,"p_target_type": string }; Returns: number
                           },
"respond_transfer":
{ Args: { "p_accept": boolean,"p_transfer_id": string }; Returns: string
                           },
"revert_event_edit":
{ Args: { "p_audit_id": number }; Returns: undefined
                           },
"review_article":
{ Args: { "p_approve": boolean,"p_article_id": string }; Returns: undefined
                           },
"review_series_edition":
{ Args: { "p_approve": boolean,"p_id": string,"p_reason"?: string }; Returns: undefined
                           },
"revoke_organiser":
{ Args: { "p_reason": string,"p_user_id": string }; Returns: undefined
                           },
"search_events":
{ Args: { "p_after_id"?: string,"p_after_starts_at"?: string,"p_city"?: string,"p_free"?: boolean,"p_from"?: string,"p_host_page"?: string,"p_institution"?: string,"p_limit"?: number,"p_mode"?: string,"p_q"?: string,"p_subtype"?: string,"p_to"?: string,"p_topic"?: string,"p_type"?: string }; Returns: {
              "address": string | null,
"approved_at": string | null,
"approved_by": string | null,
"auto_approved": boolean,
"cancelled_at": string | null,
"capacity": number | null,
"city": string | null,
"cover_path": string | null,
"created_at": string,
"created_by": string | null,
"description_md": string | null,
"details": NonNullable<Json>,
"ends_at": string,
"host_institution_id": string | null,
"host_page_id": string | null,
"host_page_suggestion": string | null,
"id": string,
"mode": string,
"online_url": string | null,
"photo_album_url": string | null,
"previous_mode": string | null,
"previous_starts_at": string | null,
"price_lkr": number | null,
"registration_mode": string,
"registration_url": string | null,
"removed_at": string | null,
"search": unknown,
"slug": string,
"starts_at": string,
"status": string,
"submitted_by": string | null,
"subtype": string | null,
"summary": string,
"tags": (string)[],
"title": string,
"topics": (string)[],
"type": string,
"updated_at": string,
"venue_name": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "events"
        isOneToOne: false
        isSetofReturn: true
      } },
"set_admin_note":
{ Args: { "p_event_id": string,"p_note": string }; Returns: undefined
                           },
"set_verified":
{ Args: { "p_reason": string,"p_target_id": string,"p_target_type": string,"p_verified": boolean }; Returns: undefined
                           },
"start_transfer":
{ Args: { "p_target_id": string,"p_target_type": string,"p_to_handle": string }; Returns: string
                           },
"unhide_comment":
{ Args: { "p_comment_id": string }; Returns: undefined
                           },
"unpublish_all":
{ Args: { "p_reason": string,"p_target_id": string,"p_target_type": string }; Returns: number
                           },
"unpublish_event":
{ Args: { "p_abuse"?: boolean,"p_event_id": string,"p_reason": string }; Returns: undefined
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
