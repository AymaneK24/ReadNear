// This file was auto-generated. Do not edit.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      admins: {
        Row: {
          created_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      articles: {
        Row: {
          author_id: string
          book_id: number | null
          cover: string | null
          created_at: string
          html: string
          id: string
          published_at: string | null
          status: string
          subtitle: string
          title: string
          updated_at: string
        }
        Insert: {
          author_id?: string
          book_id?: number | null
          cover?: string | null
          created_at?: string
          html?: string
          id?: string
          published_at?: string | null
          status?: string
          subtitle?: string
          title?: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          book_id?: number | null
          cover?: string | null
          created_at?: string
          html?: string
          id?: string
          published_at?: string | null
          status?: string
          subtitle?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "articles_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
        ]
      }
      books: {
        Row: {
          author: string
          category: string
          cover_url: string | null
          created_at: string
          created_by: string | null
          dedupe_key: string | null
          description: string | null
          id: number
          ol_key: string | null
          title: string
          year: number | null
        }
        Insert: {
          author?: string
          category?: string
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          dedupe_key?: string | null
          description?: string | null
          id?: never
          ol_key?: string | null
          title: string
          year?: number | null
        }
        Update: {
          author?: string
          category?: string
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          dedupe_key?: string | null
          description?: string | null
          id?: never
          ol_key?: string | null
          title?: string
          year?: number | null
        }
        Relationships: []
      }
      follows: {
        Row: {
          created_at: string
          followee_id: string
          follower_id: string
        }
        Insert: {
          created_at?: string
          followee_id: string
          follower_id?: string
        }
        Update: {
          created_at?: string
          followee_id?: string
          follower_id?: string
        }
        Relationships: []
      }
      messages: {
        Row: {
          body: string
          created_at: string
          id: number
          request_id: number
          sender_id: string
        }
        Insert: {
          body: string
          created_at?: string
          id?: never
          request_id: number
          sender_id?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: never
          request_id?: number
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_books: {
        Row: {
          book_id: number
          partner_id: number
        }
        Insert: {
          book_id: number
          partner_id: number
        }
        Update: {
          book_id?: number
          partner_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "partner_books_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_books_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_contacts: {
        Row: {
          contact_email: string
          partner_id: number
        }
        Insert: {
          contact_email: string
          partner_id: number
        }
        Update: {
          contact_email?: string
          partner_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "partner_contacts_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: true
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      partners: {
        Row: {
          about: string
          address: string | null
          applicant_id: string | null
          contact_email: string | null
          created_at: string
          hours: string | null
          id: number
          kind: string
          lat: number | null
          lng: number | null
          name: string
          status: string
          website: string | null
        }
        Insert: {
          about?: string
          address?: string | null
          applicant_id?: string | null
          contact_email?: string | null
          created_at?: string
          hours?: string | null
          id?: never
          kind: string
          lat?: number | null
          lng?: number | null
          name: string
          status?: string
          website?: string | null
        }
        Update: {
          about?: string
          address?: string | null
          applicant_id?: string | null
          contact_email?: string | null
          created_at?: string
          hours?: string | null
          id?: never
          kind?: string
          lat?: number | null
          lng?: number | null
          name?: string
          status?: string
          website?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          bio: string
          created_at: string
          display_name: string
          id: string
          interests: string[]
          job: string
          links: Json
          onboarded: boolean
          photo: string | null
          spot_lat: number | null
          spot_lng: number | null
          spot_name: string | null
          updated_at: string
          verified: boolean
        }
        Insert: {
          bio?: string
          created_at?: string
          display_name?: string
          id?: string
          interests?: string[]
          job?: string
          links?: Json
          onboarded?: boolean
          photo?: string | null
          spot_lat?: number | null
          spot_lng?: number | null
          spot_name?: string | null
          updated_at?: string
          verified?: boolean
        }
        Update: {
          bio?: string
          created_at?: string
          display_name?: string
          id?: string
          interests?: string[]
          job?: string
          links?: Json
          onboarded?: boolean
          photo?: string | null
          spot_lat?: number | null
          spot_lng?: number | null
          spot_name?: string | null
          updated_at?: string
          verified?: boolean
        }
        Relationships: []
      }
      profiles_private: {
        Row: {
          auto_send: boolean
          created_at: string
          date_of_birth: string
          device_import_done_at: string | null
          face_checked_at: string | null
          first_name: string
          id: string
          last_name: string
          radius_km: number
          terms_accepted_at: string
          theme: string
          updated_at: string
          voice_lang: string | null
          voice_on: boolean
        }
        Insert: {
          auto_send?: boolean
          created_at?: string
          date_of_birth: string
          device_import_done_at?: string | null
          face_checked_at?: string | null
          first_name: string
          id?: string
          last_name: string
          radius_km?: number
          terms_accepted_at?: string
          theme?: string
          updated_at?: string
          voice_lang?: string | null
          voice_on?: boolean
        }
        Update: {
          auto_send?: boolean
          created_at?: string
          date_of_birth?: string
          device_import_done_at?: string | null
          face_checked_at?: string | null
          first_name?: string
          id?: string
          last_name?: string
          radius_km?: number
          terms_accepted_at?: string
          theme?: string
          updated_at?: string
          voice_lang?: string | null
          voice_on?: boolean
        }
        Relationships: []
      }
      quotes: {
        Row: {
          body: string
          book_id: number
          created_at: string
          owner_id: string
        }
        Insert: {
          body: string
          book_id: number
          created_at?: string
          owner_id?: string
        }
        Update: {
          body?: string
          book_id?: number
          created_at?: string
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quotes_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
        ]
      }
      requests: {
        Row: {
          book_id: number
          created_at: string
          give_book_id: number | null
          id: number
          kind: string
          owner_id: string
          requester_id: string
          requester_shelf_applied: boolean
          status: string
          updated_at: string
        }
        Insert: {
          book_id: number
          created_at?: string
          give_book_id?: number | null
          id?: never
          kind: string
          owner_id: string
          requester_id?: string
          requester_shelf_applied?: boolean
          status?: string
          updated_at?: string
        }
        Update: {
          book_id?: number
          created_at?: string
          give_book_id?: number | null
          id?: never
          kind?: string
          owner_id?: string
          requester_id?: string
          requester_shelf_applied?: boolean
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "requests_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_give_book_id_fkey"
            columns: ["give_book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
        ]
      }
      shelf: {
        Row: {
          book_id: number
          created_at: string
          owner_id: string
          status: string
          updated_at: string
        }
        Insert: {
          book_id: number
          created_at?: string
          owner_id?: string
          status: string
          updated_at?: string
        }
        Update: {
          book_id?: number
          created_at?: string
          owner_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shelf_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      km_between: {
        Args: { lat1: number; lat2: number; lng1: number; lng2: number }
        Returns: number
      }
      nearby: {
        Args: { radius_km?: number }
        Returns: {
          book_count: number
          id: string
          kind: string
          km: number
          lat: number
          lng: number
          name: string
          photo: string
          spot_name: string
          verified: boolean
        }[]
      }
      nearby_books: {
        Args: { categories?: string[]; radius_km?: number; search?: string }
        Returns: {
          author: string
          book_id: number
          category: string
          cover_url: string
          holder_id: string
          holder_kind: string
          holder_name: string
          km: number
          title: string
        }[]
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

type DatabaseWithoutInternals = Omit<Database, "__InternalAmplify">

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
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
